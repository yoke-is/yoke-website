// POST /api/support/replace-link: the person a ticket belongs to swaps its secret link for a new one.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { ADMIN, setup } from "./support-env.mjs";

const tokenOf = (url) => url.split("#")[1];
const file = async (s, email, token) => (await s.req("/api/tickets", { method: "POST", token, body: { email, subject: "Crash", message: "It crashed." } })).body;
const replace = (s, number, token) => s.req("/api/support/replace-link", { method: "POST", token, body: { number } });
const open = (s, url, message) => s.req("/api/tickets/thread", { headers: { "x-ticket-token": tokenOf(url) }, ...(message && { method: "POST", body: { message } }) });

for (const [how, email, account] of [["made from their account", "typed@example.com", "tok-mark"], ["filed signed out to an address they verified", "mark@work.example", undefined]]) {
  test(`a ticket ${how}: the old link is refused and the new one works`, async () => {
    const s = setup();
    const made = await file(s, email, account);
    const before = { ...s.db.prepare("SELECT * FROM tickets").get() };
    s.sent.length = 0;

    const r = await replace(s, made.number, "tok-mark");
    assert.equal(r.status, 200);
    assert.match(r.body.url, /^https:\/\/yoke\.is\/support\/t\/#[0-9a-f]{48}$/);
    assert.notEqual(r.body.url, made.url);

    assert.equal((await open(s, made.url)).status, 404, "the old link reads nothing");
    assert.equal((await open(s, made.url, "still me")).status, 404, "nor can it reply");
    const view = await open(s, r.body.url);
    assert.deepEqual(view.body.ticket.messages.map((m) => m.body), ["It crashed."]);
    assert.equal((await open(s, r.body.url, "Thanks")).status, 200);

    const mine = (await s.req("/api/support/my-tickets", { token: "tok-mark" })).body.tickets;
    assert.deepEqual(mine.map((t) => t.url), [r.body.url], "the list has the new link");
    const { token: _old, updated_at: _a, ...rest } = before;
    const { token: _new, updated_at: _b, ...now } = s.db.prepare("SELECT * FROM tickets").get();
    assert.deepEqual(now, rest, "nothing else about the ticket changes");
    assert.deepEqual(s.sent.map((m) => m.to[0]), ["ops@example.com"], "only the reply is mailed");
    assert.ok(s.sent[0].text.includes(r.body.url), "mail carries the new link from then on");
  });
}

test("nobody else can replace a ticket's link, whatever they hold", async () => {
  const s = setup();
  // Dro's own ticket, though the address typed on it is one Mark verified.
  const dros = await file(s, "mark@example.com", "tok-dro");
  const typed = await file(s, "someone@example.com");
  const marks = await file(s, "mark@example.com");
  const tokens = () => s.db.prepare("SELECT token FROM tickets ORDER BY id").all().map((t) => t.token);
  const before = tokens();
  // tok-dev has Mark's user id on another Clerk instance; tok-eve and tok-dro have no verified address.
  for (const [ticket, who, status] of [
    [marks, "tok-eve", 404], [marks, "tok-dro", 404], [typed, "tok-mark", 404], [marks, "tok-dev", 401],
    [marks, "tok-ban", 401], [marks, "tok-nobody", 401], [marks, undefined, 401], [marks, "tok-down", 503],
  ]) assert.equal((await replace(s, ticket.number, who)).status, status, `${who} on #${ticket.number}`);
  // The one Dro made from an account isn't Mark's.
  s.db.prepare("UPDATE tickets SET email = 'mark@example.com' WHERE id = ?1").run(dros.number);
  assert.equal((await replace(s, dros.number, "tok-mark")).status, 404);
  // Nor is one from another Clerk instance's account that has Mark's user id.
  const { user_id, issuer } = s.db.prepare("SELECT user_id, issuer FROM tickets WHERE id = ?1").get(dros.number);
  s.db.prepare("UPDATE tickets SET user_id = 'user_mark', issuer = 'https://dev.clerk.accounts.dev' WHERE id = ?1").run(dros.number);
  assert.equal((await replace(s, dros.number, "tok-mark")).status, 404);
  s.db.prepare("UPDATE tickets SET user_id = ?1, issuer = ?2 WHERE id = ?3").run(user_id, issuer, dros.number);
  // Holding the link proves nothing.
  const held = await s.req("/api/support/replace-link", { method: "POST", body: { number: marks.number }, headers: { "x-ticket-token": marks.token } });
  assert.equal(held.status, 401);
  assert.equal((await replace(s, 999, "tok-mark")).status, 404, "a ticket that isn't there answers as one that isn't theirs");
  assert.deepEqual(tokens(), before);
});

test("a malformed request changes nothing", async () => {
  const s = setup();
  const t = await file(s, "mark@example.com");
  for (const number of [undefined, null, "1", 1.5, 0, -1, [1], 2 ** 60]) assert.equal((await replace(s, number, "tok-mark")).status, 400, String(number));
  assert.equal((await s.req("/api/support/replace-link", { method: "POST", token: "tok-mark", body: { number: t.number }, headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await s.req("/api/support/replace-link", { token: "tok-mark" })).status, 405);
  assert.equal((await open(s, t.url)).status, 200);
});

test("an account over its limit is refused before its profile is read", async () => {
  const s = setup();
  const t = await file(s, "mark@example.com");
  const keys = [];
  s.env.TICKETS_RL = { limit: async ({ key }) => (keys.push(key), { success: false }) };
  const asked = [];
  const real = s.env.IDENTITY.whoami;
  s.env.IDENTITY.whoami = (token, opts) => (asked.push(opts.profile), real(token, opts));
  assert.equal((await replace(s, t.number, "tok-mark")).status, 429);
  assert.deepEqual(asked, [false]);
  assert.deepEqual(keys, ["link:https://clerk.yoke.is user_mark"], "counted apart from the tickets it makes");
  assert.equal((await open(s, t.url)).status, 200);
});

// Sends `message` to `path`, replacing the ticket's link while the message is still arriving: after the
// ticket was looked up, before anything is written.
async function sendWhileReplaced(s, number, path, headers, message) {
  let url;
  const body = new ReadableStream({
    async pull(c) {
      url = (await replace(s, number, "tok-mark")).body.url;
      c.enqueue(new TextEncoder().encode(JSON.stringify({ message })));
      c.close();
    },
  }, { highWaterMark: 0 });
  const pending = [];
  const res = await worker.fetch(new Request(`https://yoke.is${path}`, { method: "POST", duplex: "half", body,
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...headers } }), s.env, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  return { status: res.status, url };
}

test("a reply already on its way through the old link isn't kept once the link is replaced", async () => {
  const s = setup();
  const t = await file(s, "mark@example.com");
  s.db.prepare("UPDATE tickets SET status = 'resolved'").run();
  s.sent.length = 0;
  const r = await sendWhileReplaced(s, t.number, "/api/tickets/thread", { "x-ticket-token": t.token }, "as Mark");
  assert.equal(r.status, 404);
  const { ticket } = (await open(s, r.url)).body;
  assert.deepEqual([ticket.status, ticket.messages.map((m) => m.body)], ["resolved", ["It crashed."]]);
  assert.deepEqual(s.sent, [], "and nobody is mailed about it");
});

test("support's reply is kept, and mailed with the new link, when the link is replaced meanwhile", async () => {
  const s = setup();
  const t = await file(s, "mark@example.com");
  s.sent.length = 0;
  const r = await sendWhileReplaced(s, t.number, `/api/admin/tickets/${t.number}/messages`, { authorization: `Bearer ${ADMIN}` }, "Try again");
  assert.equal(r.status, 200);
  assert.deepEqual((await open(s, r.url)).body.ticket.messages.map((m) => m.body), ["It crashed.", "Try again"]);
  assert.equal(s.sent.length, 1);
  assert.ok(s.sent[0].text.includes(r.url), "the link in the mail works");
});

test("a group member's reply from the queue is kept, and mailed with the new link, when the link is replaced meanwhile", async () => {
  const s = setup();
  assert.equal((await s.req("/api/admin/cs-members", { method: "POST", token: ADMIN, body: { issuer: "https://clerk.yoke.is", user: "user_dro", name: "Dro" } })).status, 200);
  const t = await file(s, "mark@example.com");
  s.sent.length = 0;
  const r = await sendWhileReplaced(s, t.number, `/api/support/tickets/${t.number}/messages`, { authorization: "Bearer tok-dro" }, "Try again");
  assert.equal(r.status, 200);
  assert.equal(s.sent.length, 1);
  assert.ok(s.sent[0].text.includes(r.url), "the link in the mail works");
});

test("a reply support saved is mailed even when the database fails right after", async () => {
  const s = setup();
  const t = await file(s, "mark@example.com");
  s.sent.length = 0;
  const { batch, prepare } = s.env.DB;
  s.env.DB = { ...s.env.DB, prepare: prepare.bind(s.env.DB), batch: async (statements) => {
    const saved = await batch.call(s.env.DB, statements);
    s.env.DB.prepare = () => { throw new Error("D1 is down"); };
    return saved;
  } };
  assert.equal((await s.req(`/api/admin/tickets/${t.number}/messages`, { method: "POST", token: ADMIN, body: { message: "Try again" } })).status, 200);
  assert.equal(s.sent.length, 1);
  assert.ok(s.sent[0].text.includes(t.url));
});

test("a reply through a replaced link says the link is gone, even when the ticket or the storage has no room", async () => {
  for (const fill of [
    (s, id) => { for (let i = 0; i < 1000; i++) s.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?1, 'user', 'x', '2026-01-01')").run(id); },
    (s) => s.db.prepare("UPDATE ticket_storage SET bytes = 1e12").run(),
  ]) {
    const s = setup();
    const t = await file(s, "mark@example.com");
    fill(s, t.number);
    assert.ok([409, 503].includes((await open(s, t.url, "no room")).status), "the ticket really is full");
    const r = await sendWhileReplaced(s, t.number, "/api/tickets/thread", { "x-ticket-token": t.token }, "as Mark");
    assert.equal(r.status, 404);
  }
});

test("a deleted ticket's link can't be replaced", async () => {
  const s = setup();
  for (const [email, account] of [["mark@example.com", undefined], ["mark@example.com", "tok-mark"]]) {
    const t = await file(s, email, account);
    assert.equal((await s.req(`/api/admin/tickets/${t.number}`, { method: "DELETE", token: ADMIN })).status, 200);
    assert.equal((await replace(s, t.number, "tok-mark")).status, 404);
  }
});
