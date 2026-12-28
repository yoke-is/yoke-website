// A ticket's picture: who may send one, how much is kept, who can see it and when it goes. The site's Worker
// over real SQLite (test/support-env.mjs), and the two pages that show it in headless Chrome.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { addMessage, LIMITS, PICTURES, purgeTickets, setStatus, ticketById } from "../src/tickets.js";
import { ADMIN, setup } from "./support-env.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the support pages' checks");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const body = (over = {}) => ({ email: "typed@example.com", subject: "This part", message: "Part of the window", source: "app", type: "bug", picture: PNG, ...over });
const make = (s, over, token = "tok-mark") => s.req("/api/tickets", { method: "POST", token, body: body(over) });
const count = (s) => s.db.prepare("SELECT count(*) AS n FROM ticket_pictures").get().n;
const linked = (s, t, path = "/api/tickets/picture", method = "GET") => s.req(path, { method, headers: { "x-ticket-token": t.token } });
async function quietly(run) {
  const real = console.error;
  const said = [];
  console.error = (...a) => said.push(a.join(" "));
  try { return [await run(), said]; } finally { console.error = real; }
}

test("a signed-in person's ticket keeps its picture, for its link and for the support group only", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const t = (await make(s)).body;
  assert.equal(t.picture_dropped, undefined);
  assert.match(s.sent[0].text, /It has a picture: open the ticket to see it\./);
  assert.ok(s.sent.every((m) => !JSON.stringify(m).includes("base64")), "no email carries it");
  const thread = (await linked(s, t, "/api/tickets/thread")).body.ticket;
  assert.equal(thread.picture, true, "the thread says there is one, and doesn't carry it");
  assert.deepEqual((await linked(s, t)).body, { ok: true, picture: PNG });
  assert.equal((await linked(s, { token: "0".repeat(48) })).status, 404);
  assert.equal((await linked(s, t, "/api/tickets/picture", "POST")).status, 405);

  const path = `/api/support/tickets/${t.number}`;
  assert.equal((await s.req(path, { token: "tok-mark" })).body.ticket.picture, true);
  assert.deepEqual((await s.req(`${path}/picture`, { token: "tok-mark" })).body, { ok: true, picture: PNG });
  assert.equal((await s.req(`${path}/picture`, { token: "tok-eve" })).status, 403, "an account outside the group");
  assert.equal((await s.req(`${path}/picture`)).status, 401);
  assert.equal((await s.req(`${path}/picture`, { method: "POST", token: "tok-mark", body: {} })).status, 405);

  const bare = (await make(s, { picture: undefined })).body;
  assert.equal((await linked(s, bare, "/api/tickets/thread")).body.ticket.picture, false);
  assert.equal((await linked(s, bare)).status, 404);
});

test("only a plain picture from a signed-in person is taken", async () => {
  const s = setup();
  for (const picture of [
    "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", "data:text/html;base64,PGI+", "https://example.com/a.png",
    `${PNG}" onerror="x`, "data:image/png;base64,",
  ]) assert.deepEqual([(await make(s, { picture })).status, count(s)], [400, 0], picture);
  const most = "data:image/jpeg;base64,".padEnd(LIMITS.picture, "A");
  assert.equal((await make(s, { picture: `${most}A` })).body.error, "picture_too_long");
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM tickets").get().n, 0, "a refused picture makes no ticket");
  assert.equal((await make(s, { picture: most })).status, 200, "the longest one goes");
  assert.equal(count(s), 1);
  const out = await s.req("/api/tickets", { method: "POST", body: body() });
  assert.deepEqual([out.status, count(s)], [200, 1], "signed out, the ticket is made without it");
});

test("only a sign-in that was checked may send the longer request, and it is checked before the request is read", async () => {
  const s = setup();
  // A body of 100 KB, past the usual limit, that notes when it is first read.
  const send = async (token, over = {}) => {
    const seen = [];
    const whoami = s.env.IDENTITY.whoami;
    const env = { ...s.env, ...over, IDENTITY: { whoami: async (...a) => { const r = await whoami(...a); seen.push("checked"); return r; } } };
    const text = new TextEncoder().encode(JSON.stringify(body({ filler: "x".repeat(100 * 1024) })));
    const stream = new ReadableStream({ pull(c) { seen.push("read"); c.enqueue(text); c.close(); } }, { highWaterMark: 0 });
    const res = await worker.fetch(new Request("https://yoke.is/api/tickets", {
      method: "POST", body: stream, duplex: "half",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...(token && { authorization: `Bearer ${token}` }) },
    }), env, s.ctx);
    return [res.status, (await res.json()).error, seen.join()];
  };
  assert.deepEqual(await send("made-up"), [401, "sign_in_required", "checked"]);
  assert.deepEqual(await send("tok-dev"), [401, "sign_in_required", "checked"], "another issuer's account");
  assert.deepEqual(await send("tok-down"), [503, "unavailable", "checked"]);
  const over = { TICKETS_RL: { limit: async ({ key }) => ({ success: !key.startsWith("account:") }) } };
  assert.deepEqual(await send("tok-mark", over), [429, "rate_limited", "checked"], "an account past its rate limit");
  assert.deepEqual(await send(null), [413, "too_large", "read"], "signed out, the usual limit");
  assert.equal(count(s), 0);
  assert.deepEqual(await send("tok-mark"), [200, undefined, "checked,read,checked"]);
  assert.equal(count(s), 1);
});

test("past one account's share, or everyone's, a ticket is kept without its picture and says so", async () => {
  const s = setup();
  const first = (await make(s)).body.number;
  const size = (n) => s.db.prepare("UPDATE ticket_pictures SET size = ?1 WHERE ticket_id = ?2").run(n, first);
  size(PICTURES.one - PNG.length);
  assert.equal((await make(s)).body.picture_dropped, undefined, "exactly full still fits");
  s.sent.length = 0;
  const [full, said] = await quietly(() => make(s));
  assert.deepEqual([full.status, full.body.picture_dropped, count(s)], [200, true, 2]);
  assert.match(said.join(), /full: kept a ticket without its picture/);
  assert.match(s.sent[0].text, /There was no room to store the picture\./);
  assert.match(s.sent[1].text, /We had no room to store the picture you sent/);
  const other = await make(s, {}, "tok-dro");
  assert.deepEqual([other.status, other.body.picture_dropped, count(s)], [200, undefined, 3], "someone else's share is their own");
  size(PICTURES.all);
  assert.equal((await quietly(() => make(s, {}, "tok-eve")))[0].body.picture_dropped, true, "everyone's together");
});

test("a picture goes 90 days after its ticket is resolved, and at once when the ticket is deleted", async () => {
  const s = setup();
  const [old, fresh, open, gone] = [(await make(s)).body, (await make(s)).body, (await make(s)).body, (await make(s)).body];
  const resolve = (t, at) => s.db.prepare("UPDATE tickets SET status = 'resolved', resolved_at = ?1 WHERE id = ?2").run(at, t.number);
  resolve(old, "2026-01-01T00:00:00.000Z");
  resolve(fresh, "2026-04-01T00:00:00.000Z");
  assert.equal((await s.req(`/api/admin/tickets/${gone.number}`, { method: "DELETE", token: ADMIN })).status, 200);
  await purgeTickets(s.env, Date.parse("2026-04-15"));
  assert.deepEqual(s.db.prepare("SELECT ticket_id AS id FROM ticket_pictures ORDER BY 1").all().map((r) => r.id), [fresh.number, open.number]);
  assert.equal((await linked(s, old, "/api/tickets/thread")).body.ticket.picture, false);
});

test("a picture can't be read from 90 days after its ticket is resolved, even before the daily cleanup, and writing again doesn't bring it back", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const ago = (days, ms = 0) => new Date(Date.now() - days * 86400e3 + ms).toISOString();
  const made = async (at) => {
    const t = (await make(s)).body;
    s.db.prepare("UPDATE tickets SET status = 'resolved', resolved_at = ?1 WHERE id = ?2").run(at, t.number);
    return t;
  };
  const reads = async (t) => {
    const group = `/api/support/tickets/${t.number}`;
    return [
      (await linked(s, t)).status, (await s.req(`${group}/picture`, { token: "tok-mark" })).status,
      (await linked(s, t, "/api/tickets/thread")).body.ticket.picture, (await s.req(group, { token: "tok-mark" })).body.ticket.picture,
    ];
  };
  const [due, replied, reopened] = [await made(ago(90, -60e3)), await made(ago(90, -60e3)), await made(ago(90, -60e3))];
  const [early, earlyReplied, earlyReopened] = [await made(ago(90, 60e3)), await made(ago(90, 60e3)), await made(ago(90, 60e3))];
  assert.deepEqual(await reads(due), [404, 404, false, false]);
  assert.deepEqual(await reads(early), [200, 200, true, true], "a minute before, it is still there");
  for (const t of [replied, earlyReplied]) await addMessage(s.env, await ticketById(s.env, t.number), "user", "Again");
  for (const t of [reopened, earlyReopened]) await setStatus(s.env, await ticketById(s.env, t.number), "awaiting_support");
  for (const t of [replied, reopened]) assert.deepEqual(await reads(t), [404, 404, false, false]);
  for (const t of [earlyReplied, earlyReopened]) assert.deepEqual(await reads(t), [200, 200, true, true]);
});

test("the ticket's page and the support group's page show the picture, and read it once", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const t = (await make(s)).body;
  const bare = (await make(s, { picture: undefined })).body;
  const asked = [];
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  const page = (req) => {
    const { pathname } = new URL(req.url);
    if (pathname.endsWith("/picture")) asked.push(pathname);
    return worker.fetch(req, pathname.startsWith("/admin") ? pageEnv : s.env, s.ctx);
  };
  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    const until = async (expression, what) => {
      for (let n = 0; n < 250; n++) { if (await evaluate(expression)) return; await sleep(20); }
      assert.fail(`never saw ${what}`);
    };
    const drawn = `(() => { const i = document.getElementById("ticket-picture"); return Boolean(i) && !i.hidden && i.naturalWidth === 1; })()`;
    await send("Page.navigate", { url: `${origin}/support/t/#${t.token}` });
    await until(drawn, "the picture on the ticket's page");
    await evaluate(`document.querySelector("#reply-form textarea").value = "More"; document.getElementById("reply-form").requestSubmit()`);
    await until(`document.querySelectorAll("#ticket-thread li").length === 2`, "the reply");
    assert.deepEqual(asked, ["/api/tickets/picture"], "reading the thread again doesn't read the picture again");
    await send("Page.navigate", { url: "about:blank" });
    await send("Page.navigate", { url: `${origin}/support/t/#${bare.token}` });
    await until(`document.querySelectorAll("#ticket-thread li").length === 1`, "the ticket without one");
    assert.equal(await evaluate(drawn), false);
    assert.equal(asked.length, 1);

    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.Clerk = { load: async () => {}, session: { getToken: async () => "tok-mark" } }` });
    await send("Page.navigate", { url: `${origin}/admin#t${t.number}` });
    await until(drawn, "the picture on the group's page");
    await evaluate(`location.hash = "#t${bare.number}"`);
    await until(`document.getElementById("ticket-subject").textContent.startsWith("#${bare.number} ")`, "the other ticket");
    assert.equal(await evaluate(`document.getElementById("ticket-picture").hidden`), true, "another ticket's picture doesn't stay");
    assert.deepEqual(errors, []);
  }, page);
});
