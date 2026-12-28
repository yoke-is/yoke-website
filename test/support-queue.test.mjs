// The customer success group's queue (src/support-queue.js) and its page (src/admin-page.js): real
// SQLite with the real migrations, and a fake of the relay's Identity entrypoint.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { ADMIN, LIVE, setup } from "./support-env.mjs";
import { QUEUE_PAGE } from "../src/support-queue.js";
import { THREAD_MAX, addMessage } from "../src/tickets.js";
import { publishableKey } from "../src/admin-page.js";

const ROUTES = (id) => [
  ["GET", "/api/support/queue"],
  ["GET", "/api/support/queue?status=resolved"],
  ["GET", `/api/support/tickets/${id}`],
  ["POST", `/api/support/tickets/${id}/messages`, { message: "hi" }],
  ["PATCH", `/api/support/tickets/${id}`, { status: "resolved" }],
  ["GET", "/api/support/tickets/999999"],
];

test("support queue: anyone outside the group is refused on every route and changes nothing", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const id = await s.ticket("Crash");
  const before = s.db.prepare("SELECT status, updated_at FROM tickets WHERE id = ?1").get(id);
  const mails = s.sent.length;
  for (const [method, path, body] of ROUTES(id)) {
    for (const [token, status, error] of [
      [undefined, 401, "sign_in_required"],
      ["tok-nobody", 401, "sign_in_required"],
      ["tok-dev", 401, "sign_in_required"],
      ["tok-eve", 403, "not_a_member"],
      [ADMIN, 401, "sign_in_required"],
      ["tok-down", 503, "unavailable"],
    ]) {
      const r = await s.req(path, { method, body, token });
      assert.equal(r.status, status, `${method} ${path} as ${token}`);
      assert.deepEqual(r.body, { ok: false, error }, `${method} ${path} as ${token}`);
    }
  }
  assert.deepEqual(s.db.prepare("SELECT status, updated_at FROM tickets WHERE id = ?1").get(id), before);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE ticket_id = ?1").get(id).n, 1);
  assert.equal(s.sent.length, mails, "no email");

  const unbound = setup({ identity: false });
  for (const [method, path, body] of ROUTES(1)) {
    assert.equal((await unbound.req(path, { method, body, token: "tok-mark" })).status, 503, `${method} ${path} with no binding`);
  }
});

test("support queue: needing a reply first, each oldest first; resolved only when asked", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const waitNew = await s.ticket("Waiting new", { at: "2026-12-20T10:00:00.000Z" });
  const userOld = await s.ticket("User old", { status: "awaiting_user", at: "2026-12-01T10:00:00.000Z" });
  const waitOld = await s.ticket("Waiting old", { at: "2026-12-10T10:00:00.000Z" });
  const userNew = await s.ticket("User new", { status: "awaiting_user", at: "2026-12-19T10:00:00.000Z" });
  const done = await s.ticket("Done", { status: "resolved", at: "2026-12-02T10:00:00.000Z" });
  const done2 = await s.ticket("Done later", { status: "resolved", at: "2026-12-15T10:00:00.000Z" });

  const r = await s.req("/api/support/queue", { token: "tok-mark" });
  assert.equal(r.status, 200);
  assert.equal(r.body.view, "open");
  assert.equal(r.body.more, false);
  assert.deepEqual(r.body.tickets.map((t) => t.id), [waitOld, waitNew, userOld, userNew]);
  assert.deepEqual(Object.keys(r.body.tickets[0]).sort(), ["created_at", "email", "id", "source", "status", "subject", "type", "updated_at", "waiting_since"]);
  assert.equal(r.body.tickets[0].email, "waitingold@example.com");

  const ids = async (status) => (await s.req(`/api/support/queue?status=${status}`, { token: "tok-mark" })).body.tickets.map((t) => t.id);
  assert.deepEqual(await ids("awaiting_support"), [waitOld, waitNew]);
  assert.deepEqual(await ids("awaiting_user"), [userOld, userNew]);
  assert.deepEqual(await ids("resolved"), [done2, done], "resolved: most recent first");
  assert.deepEqual((await s.req("/api/support/queue?status=all", { token: "tok-mark" })).body, { ok: false, error: "invalid_status" });
  assert.equal((await s.req("/api/support/queue", { method: "POST", token: "tok-mark" })).status, 405);
});

test("support queue: a follow-up doesn't lose the person their place; a reply from support starts a new wait", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const old = await s.ticket("Old", { at: "2026-12-10T10:00:00.000Z" });
  const newer = await s.ticket("Newer", { at: "2026-12-15T10:00:00.000Z" });
  const say = (id, role, at) => addMessage(s.env, { id }, role, "Any update?", new Date(at));
  const ids = async () => (await s.req("/api/support/queue?status=awaiting_support", { token: "tok-mark" })).body.tickets.map((t) => t.id);
  await say(old, "user", "2026-12-18T10:00:00.000Z");
  assert.deepEqual(await ids(), [old, newer], "still waiting since its first message");
  await say(old, "admin", "2026-12-19T10:00:00.000Z");
  await say(old, "user", "2026-12-20T10:00:00.000Z");
  assert.deepEqual(await ids(), [newer, old], "answered, so waiting only since the next message");
});

test("support queue: a ticket resolved or put to waiting on the person without a reply starts a new wait when they write again", async () => {
  for (const status of ["resolved", "awaiting_user"]) {
    const s = setup();
    await s.addMember("user_mark", "Mark");
    const old = await s.ticket("Old", { at: "2026-12-10T10:00:00.000Z" });
    const newer = await s.ticket("Newer", { at: "2026-12-15T10:00:00.000Z" });
    const waits = async () => (await s.req("/api/support/queue?status=awaiting_support", { token: "tok-mark" })).body.tickets.map((t) => [t.id, t.waiting_since]);
    const say = (at) => addMessage(s.env, { id: old }, "user", "Still broken", new Date(at));
    assert.deepEqual(await waits(), [[old, "2026-12-10T10:00:00.000Z"], [newer, "2026-12-15T10:00:00.000Z"]]);
    assert.equal((await s.req(`/api/support/tickets/${old}`, { method: "PATCH", token: "tok-mark", body: { status } })).status, 200);
    await say("2026-12-20T10:00:00.000Z");
    await say("2026-12-21T10:00:00.000Z");
    assert.deepEqual(await waits(), [[newer, "2026-12-15T10:00:00.000Z"], [old, "2026-12-20T10:00:00.000Z"]], `${status}, then two more messages`);
    // Saving the status it already has isn't an answer.
    await s.req(`/api/support/tickets/${old}`, { method: "PATCH", token: "tok-mark", body: { status: "awaiting_support" } });
    assert.deepEqual((await waits()).at(-1), [old, "2026-12-20T10:00:00.000Z"], status);
  }
});

test("support queue: a status changed by mistake and put back gives the person their place again", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const old = await s.ticket("Old", { at: "2026-12-10T10:00:00.000Z" });
  const newer = await s.ticket("Newer", { at: "2026-12-15T10:00:00.000Z" });
  const patch = (status) => s.req(`/api/support/tickets/${old}`, { method: "PATCH", token: "tok-mark", body: { status } });
  const say = (at) => addMessage(s.env, { id: old }, "user", "Still broken", new Date(at));
  const waits = async () => (await s.req("/api/support/queue?status=awaiting_support", { token: "tok-mark" })).body.tickets.map((t) => [t.id, t.waiting_since]);
  const first = [[old, "2026-12-10T10:00:00.000Z"], [newer, "2026-12-15T10:00:00.000Z"]];
  for (const out of [["resolved"], ["awaiting_user"], ["awaiting_user", "resolved"]]) {
    for (const status of [...out, "awaiting_support"]) assert.equal((await patch(status)).status, 200);
    assert.deepEqual(await waits(), first, `${out} and back`);
  }
  await say("2026-12-16T10:00:00.000Z");
  assert.deepEqual(await waits(), first, "writing again keeps it");
  // Resolved for good, then written on again: a mistake now goes back to that second wait, not the first.
  await patch("resolved");
  await say("2026-12-20T10:00:00.000Z");
  await patch("resolved");
  await patch("awaiting_support");
  assert.deepEqual((await waits()).at(-1), [old, "2026-12-20T10:00:00.000Z"]);
});

test("support queue: choosing the status a ticket already has changes nothing", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  for (const status of ["awaiting_support", "awaiting_user", "resolved"]) {
    const id = await s.ticket(`Is ${status}`, { at: "2026-12-10T10:00:00.000Z" });
    const row = () => ({ ...s.db.prepare("SELECT * FROM tickets WHERE id = ?1").get(id) });
    const patch = () => s.req(`/api/support/tickets/${id}`, { method: "PATCH", token: "tok-mark", body: { status } });
    await patch();
    s.db.prepare("UPDATE tickets SET updated_at = ?1, resolved_at = ?2 WHERE id = ?3")
      .run("2026-12-11T10:00:00.000Z", status === "resolved" ? "2026-12-11T10:00:00.000Z" : null, id);
    const before = row();
    assert.deepEqual((await patch()).body, { ok: true, status });
    assert.deepEqual(row(), before, status);
  }
});

test("support queue: only a ticket needing a reply says since when, and an answered one put back waits from then", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const id = await s.ticket("Hello", { at: "2026-12-10T10:00:00.000Z" });
  const patch = (status) => s.req(`/api/support/tickets/${id}`, { method: "PATCH", token: "tok-mark", body: { status } });
  const row = async (view) => (await s.req(`/api/support/queue?status=${view}`, { token: "tok-mark" })).body.tickets[0];
  await addMessage(s.env, { id }, "admin", "Try again", new Date("2026-12-11T10:00:00.000Z"));
  assert.equal((await row("awaiting_user")).waiting_since, null);
  await patch("resolved");
  assert.equal((await row("resolved")).waiting_since, null);
  await patch("awaiting_support");
  const back = await row("awaiting_support");
  assert.equal(back.waiting_since, back.updated_at);
  assert.ok(back.waiting_since > "2026-12-11T10:00:00.000Z");
  const seen = [
    (await s.req(`/api/support/tickets/${id}`, { token: "tok-mark" })).body.ticket,
    (await s.req(`/api/admin/tickets/${id}`, { token: ADMIN })).body.ticket,
  ];
  for (const ticket of seen) for (const kept of ["handled_to", "handled_before"]) assert.ok(!(kept in ticket), `${kept} is for the queue's order only`);
});

test("support queue: the migration counts what was written on tickets already out of the queue as handled", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  // Tickets as they were before the migration, which then runs on them.
  const columns = s.db.prepare("SELECT name FROM pragma_table_info('tickets') WHERE name LIKE 'handled%'").all();
  for (const { name } of columns) s.db.exec(`ALTER TABLE tickets DROP COLUMN ${name}`);
  const ids = {};
  for (const status of ["awaiting_support", "awaiting_user", "resolved"]) {
    ids[status] = await s.ticket(`Was ${status}`, { status, at: "2026-12-10T10:00:00.000Z" });
  }
  s.db.exec(readFileSync(new URL("../migrations/0019_ticket_handled_to.sql", import.meta.url), "utf8"));
  for (const id of Object.values(ids)) await addMessage(s.env, { id }, "user", "Hello again", new Date("2026-12-20T10:00:00.000Z"));
  const { tickets } = (await s.req("/api/support/queue?status=awaiting_support", { token: "tok-mark" })).body;
  assert.deepEqual(Object.fromEntries(tickets.map((t) => [t.id, t.waiting_since])), {
    [ids.awaiting_support]: "2026-12-10T10:00:00.000Z",
    [ids.awaiting_user]: "2026-12-20T10:00:00.000Z",
    [ids.resolved]: "2026-12-20T10:00:00.000Z",
  });
});

test("support queue: a long queue says there is more", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const insert = s.db.prepare("INSERT INTO tickets (token, email, subject, ip_hash, created_at, updated_at) VALUES (?1, 'a@example.com', 's', 'h', ?2, ?2)");
  for (let i = 0; i <= QUEUE_PAGE; i++) insert.run(`t${i}`, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString());
  const r = await s.req("/api/support/queue", { token: "tok-mark" });
  assert.equal(r.body.tickets.length, QUEUE_PAGE);
  assert.equal(r.body.more, true);
  assert.equal(r.body.tickets[0].id, 1);
});

test("support queue: every ticket in a view is reachable by asking for more pages, in order", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const insert = s.db.prepare("INSERT INTO tickets (token, email, subject, status, ip_hash, created_at, updated_at) VALUES (?1, 'a@example.com', 's', ?2, 'h', ?3, ?3)");
  const each = QUEUE_PAGE + 50;
  const ids = {};
  for (const status of ["awaiting_support", "awaiting_user", "resolved"]) {
    ids[status] = [];
    for (let i = 0; i < each; i++) ids[status].push(Number(insert.run(`${status}${i}`, status, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()).lastInsertRowid));
  }
  const read = async (status, pages) => {
    const { ok, tickets, more } = (await s.req(`/api/support/queue?status=${status}&pages=${pages}`, { token: "tok-mark" })).body;
    assert.equal(ok, true);
    return { ids: tickets.map((t) => t.id), more };
  };
  const open = [...ids.awaiting_support, ...ids.awaiting_user];
  assert.deepEqual(await read("open", 1), { ids: open.slice(0, QUEUE_PAGE), more: true });
  assert.deepEqual(await read("open", 2), { ids: open.slice(0, QUEUE_PAGE * 2), more: true });
  assert.deepEqual(await read("open", 3), { ids: open, more: false });
  assert.deepEqual(await read("awaiting_support", 2), { ids: ids.awaiting_support, more: false });
  assert.deepEqual(await read("awaiting_user", 2), { ids: ids.awaiting_user, more: false });
  assert.deepEqual(await read("resolved", 2), { ids: ids.resolved.toReversed(), more: false });

  for (const bad of ["", "0", "-1", "1.5", "01", "x", "10000"]) {
    const r = await s.req(`/api/support/queue?pages=${bad}`, { token: "tok-mark" });
    assert.deepEqual([r.status, r.body], [400, { ok: false, error: "invalid_pages" }], bad);
  }
});

test("support queue: a member opens a ticket, replies as Yoke with their name kept, and changes its status", async () => {
  const s = setup();
  const mark = await s.addMember("user_mark", "Mark");
  await s.addMember("user_dro", "DROdio");
  const id = await s.ticket("Sync broke");

  const open = await s.req(`/api/support/tickets/${id}`, { token: "tok-mark" });
  assert.equal(open.status, 200);
  const t = open.body.ticket;
  assert.equal(t.subject, "Sync broke");
  assert.equal(t.email, "syncbroke@example.com");
  assert.equal(t.signed_in, false);
  for (const hidden of ["token", "ip_hash", "user_id", "issuer", "acked"]) assert.ok(!(hidden in t), `${hidden} stays on the server`);
  assert.deepEqual(t.messages.map((m) => [m.role, m.body, m.author_name]), [["user", "About Sync broke", null]]);

  s.sent.length = 0;
  const reply = await s.req(`/api/support/tickets/${id}/messages`, { method: "POST", token: "tok-mark", body: { message: "  Try signing out and in.  " } });
  assert.deepEqual(reply.body, { ok: true, status: "awaiting_user" });
  assert.equal(s.db.prepare("SELECT author FROM ticket_messages WHERE ticket_id = ?1 ORDER BY id DESC").get(id).author, mark);
  assert.equal(s.sent.length, 1);
  assert.deepEqual(s.sent[0].to, ["syncbroke@example.com"]);
  assert.equal(s.sent[0].subject, "Re: Sync broke");
  assert.match(s.sent[0].text, /^Try signing out and in\.\n[\s\S]*https:\/\/yoke\.is\/support\/t\/#[0-9a-f]{48}/);

  // Another member sees who answered; the submitter's own page still sees only "Yoke".
  const seen = (await s.req(`/api/support/tickets/${id}`, { token: "tok-dro" })).body.ticket;
  assert.deepEqual(seen.messages.map((m) => [m.role, m.author_name]), [["user", null], ["admin", "Mark"]]);
  assert.equal(seen.status, "awaiting_user");
  const token = s.db.prepare("SELECT token FROM tickets WHERE id = ?1").get(id).token;
  const theirs = await s.req("/api/tickets/thread", { headers: { "x-ticket-token": token } });
  assert.deepEqual(theirs.body.ticket.messages.map((m) => Object.keys(m).sort()), [["body", "created_at", "role"], ["body", "created_at", "role"]]);

  for (const status of ["resolved", "awaiting_support", "awaiting_user"]) {
    const r = await s.req(`/api/support/tickets/${id}`, { method: "PATCH", token: "tok-dro", body: { status } });
    assert.deepEqual(r.body, { ok: true, status });
    const row = s.db.prepare("SELECT status, resolved_at FROM tickets WHERE id = ?1").get(id);
    assert.equal(row.status, status);
    assert.equal(row.resolved_at !== null, status === "resolved");
  }
  assert.deepEqual((await s.req(`/api/support/tickets/${id}`, { method: "PATCH", token: "tok-mark", body: { status: "deleted" } })).body, { ok: false, error: "invalid_status" });
  assert.deepEqual((await s.req(`/api/support/tickets/${id}/messages`, { method: "POST", token: "tok-mark", body: { message: "  " } })).body, { ok: false, error: "message_required" });
  assert.equal((await s.req(`/api/support/tickets/${id}/messages`, { method: "POST", token: "tok-mark", body: { message: "x".repeat(8001) } })).status, 413);
  assert.equal((await s.req(`/api/support/tickets/${id}`, { method: "PATCH", token: "tok-mark", body: { status: "resolved" }, headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await s.req(`/api/support/tickets/${id}`, { method: "DELETE", token: "tok-mark" })).status, 405);
  assert.equal((await s.req(`/api/support/tickets/${id}/messages`, { method: "GET", token: "tok-mark" })).status, 405);
  assert.deepEqual((await s.req("/api/support/tickets/999", { token: "tok-mark" })).body, { ok: false, error: "not_found" });
  for (const bad of ["0", "01", "-1", "1x", "abc", "99999999999999999"]) {
    assert.equal((await s.req(`/api/support/tickets/${bad}`, { token: "tok-mark" })).status, 404, bad);
  }
});

test("support queue: a long ticket opens at its newest messages and says older ones are left out", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const id = await s.ticket("Long one");
  const open = async () => (await s.req(`/api/support/tickets/${id}`, { token: "tok-mark" })).body.ticket;
  for (let i = 1; i < THREAD_MAX; i++) s.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?1, 'user', ?2, '2026-12-01')").run(id, `more ${i}`);
  let t = await open();
  assert.deepEqual([t.messages.length, t.messages[0].body, t.older], [THREAD_MAX, "About Long one", false]);
  await s.req(`/api/support/tickets/${id}/messages`, { method: "POST", token: "tok-mark", body: { message: "Hello." } });
  t = await open();
  assert.deepEqual([t.messages.length, t.messages[0].body, t.messages.at(-1).body, t.messages.at(-1).author_name, t.older], [THREAD_MAX, "more 1", "Hello.", "Mark", true]);
});

test("support queue: a ticket deleted by the admin is gone from every view and route, and from its maker's lists", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const made = await s.req("/api/tickets", { method: "POST", token: "tok-dro", body: { email: "typed@example.com", subject: "Mine", message: "Hi" } });
  const id = made.body.number;
  await s.req(`/api/support/tickets/${id}/messages`, { method: "POST", token: "tok-mark", body: { message: "Hello." } });
  assert.equal((await s.req("/api/support/ticket-updates", { token: "tok-dro" })).body.tickets.length, 1);
  assert.equal((await s.req("/api/support/my-tickets", { token: "tok-dro" })).body.tickets.length, 1);
  assert.equal((await s.req(`/api/admin/tickets/${id}`, { method: "DELETE", token: ADMIN })).status, 200);
  s.sent.length = 0;
  for (const [method, path, body] of ROUTES(id).filter(([, path]) => path.includes(`/tickets/${id}`))) {
    assert.deepEqual((await s.req(path, { method, body, token: "tok-mark" })).body, { ok: false, error: "not_found" }, `${method} ${path}`);
  }
  assert.equal(s.sent.length, 0);
  for (const view of ["open", "awaiting_support", "awaiting_user", "resolved"]) {
    assert.deepEqual((await s.req(`/api/support/queue?status=${view}`, { token: "tok-mark" })).body.tickets, [], view);
  }
  assert.equal((await s.req("/api/support/queue?status=deleted", { token: "tok-mark" })).status, 400);
  for (const token of ["tok-dro", "tok-mark"]) {
    assert.deepEqual((await s.req("/api/support/ticket-updates", { token })).body.tickets, []);
    assert.deepEqual((await s.req("/api/support/my-tickets", { token })).body.tickets, []);
  }
});

test("support queue: a ticket deleted while a member answers it takes nothing, and nobody is mailed", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const { prepare } = s.env.DB;
  for (const [method, path, body] of [["POST", "/messages", { message: "Hello." }], ["PATCH", "", { status: "resolved" }]]) {
    const id = await s.ticket("Going");
    s.sent.length = 0;
    // The request has found the ticket; the delete lands before its first write.
    s.env.DB.prepare = (sql) => {
      if (/^UPDATE tickets SET status/.test(sql)) {
        s.db.exec(`DELETE FROM ticket_messages WHERE ticket_id = ${id}; DELETE FROM tickets WHERE id = ${id};
          INSERT INTO tickets (id, token, email, subject, status, ip_hash, created_at, updated_at) VALUES (${id}, 'gone${id}', '', '', 'deleted', '', 'x', 'x')`);
      }
      return prepare(sql);
    };
    const r = await s.req(`/api/support/tickets/${id}${path}`, { method, body, token: "tok-mark" });
    s.env.DB.prepare = prepare;
    assert.deepEqual([r.status, r.body.error], [404, "not_found"], method);
    assert.equal(s.db.prepare("SELECT status FROM tickets WHERE id = ?1").get(id).status, "deleted");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE ticket_id = ?1").get(id).n, 0);
    assert.equal(s.sent.length, 0);
  }
});

test("support queue: a member whose account is banned is refused on every route", async () => {
  const s = setup();
  await s.addMember("user_ban", "Ban");
  const id = await s.ticket("Hello");
  const mails = s.sent.length;
  for (const [method, path, body] of ROUTES(id)) {
    const r = await s.req(path, { method, body, token: "tok-ban" });
    assert.equal(r.status, 401, `${method} ${path}`);
    assert.deepEqual(r.body, { ok: false, error: "sign_in_required" }, `${method} ${path}`);
  }
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE ticket_id = ?1").get(id).n, 1);
  assert.equal(s.db.prepare("SELECT status FROM tickets WHERE id = ?1").get(id).status, "awaiting_support");
  assert.equal(s.sent.length, mails, "no email");
});

test("support queue: a member removed from the group is refused on their next call", async () => {
  const s = setup();
  const mark = await s.addMember("user_mark", "Mark");
  const id = await s.ticket("Hello");
  assert.equal((await s.req("/api/support/queue", { token: "tok-mark" })).status, 200);
  assert.equal((await s.req(`/api/admin/cs-members/${mark}`, { method: "DELETE", token: ADMIN })).status, 200);
  for (const [method, path, body] of ROUTES(id)) {
    assert.equal((await s.req(path, { method, body, token: "tok-mark" })).status, 403, `${method} ${path}`);
  }
});

test("support queue: robin's /api/support/me and /team still answer", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  assert.equal((await s.req("/api/support/me", { token: "tok-mark" })).body.member, true);
  assert.equal((await s.req("/api/support/team", { token: "tok-eve" })).status, 200);
  assert.equal((await s.req("/api/support/nope", { token: "tok-mark" })).status, 404);
});

test("admin page: served by the Worker with Clerk from the trusted issuer only, never cached or indexed", async () => {
  const env = { TRUSTED_ISSUERS: LIVE };
  assert.equal(publishableKey(LIVE), "pk_live_Y2xlcmsueW9rZS5pcyQ");
  // The relay's /sign-in accepts a key only in this form, and only when it decodes to its own host.
  for (const host of ["clerk.yoke.is", "clerk.a.example", "clerk.ab.example"]) {
    const key = publishableKey(`https://${host}`);
    assert.match(key, /^pk_(live|test)_[A-Za-z0-9_-]+$/, key);
    assert.equal(atob(key.replace(/^pk_live_/, "")), `${host}$`);
  }
  for (const path of ["/admin", "/admin/"]) {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`), env, {});
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<script defer crossorigin="anonymous" data-clerk-publishable-key="pk_live_Y2xlcmsueW9rZS5pcyQ" src="https:\/\/clerk\.yoke\.is\/npm\/@clerk\/clerk-js@6\/dist\/clerk\.browser\.js"><\/script>/);
    assert.match(html, /<script src="\/admin\.js" defer><\/script>/);
    assert.doesNotMatch(html, /<script>|\son\w+=/, "no inline script");
    assert.equal(res.headers.get("content-security-policy"),
      "default-src 'self'; script-src 'self' https://clerk.yoke.is; connect-src 'self' https://clerk.yoke.is; worker-src 'self' blob:; " +
      "style-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  }
  const head = await worker.fetch(new Request("https://yoke.is/admin", { method: "HEAD" }), env, {});
  assert.equal(head.status, 200);
  assert.equal((await worker.fetch(new Request("https://yoke.is/admin", { method: "POST" }), env, {})).status, 405);
  const none = await (await worker.fetch(new Request("https://yoke.is/admin"), {}, {})).text();
  assert.doesNotMatch(none, /clerk/, "no issuer, no Clerk script");
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /run_worker_first = \[[^\]]*"\/admin", "\/admin\/"/, "the Worker serves /admin before static assets");
});

for (const [who, path, token] of [["an admin", "/api/admin/tickets", ADMIN], ["the support group", "/api/support/tickets", "tok-mark"]]) {
  test(`${who} can't read a ticket's diagnostics from 90 days after it is resolved, even before the daily cleanup`, async () => {
    const s = setup();
    await s.addMember("user_mark", "Mark");
    const read = async (ms) => {
      const id = await s.ticket("Crash");
      s.db.prepare("UPDATE tickets SET status = 'resolved', diagnostics = 'log tail', resolved_at = ?1 WHERE id = ?2")
        .run(new Date(Date.now() - 90 * 86400e3 - ms).toISOString(), id);
      const r = await s.req(`${path}/${id}`, { token });
      return [r.status, r.body.ticket.diagnostics];
    };
    assert.deepEqual(await read(60e3), [200, null]);
    assert.deepEqual(await read(-60e3), [200, "log tail"], "a minute before, it is still there");
  });
}
