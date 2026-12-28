// Run: node --test test/*.test.mjs. Tickets run against real SQLite (node:sqlite) with the real
// migration, behind a small D1-shaped shim; the rate limiter and Resend are faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { ACKS_PER_DAY, ADMIN_PAGE, PERSON_MESSAGES, SHARE, STORE, THREAD_BYTES, THREAD_MAX, addMessage, maybePurge, purgeTickets, setStatus, ticketById } from "../src/tickets.js";
import { DIGEST_CRON } from "../src/digest.js";
import { overSqlite } from "./d1.mjs";

const tick = () => new Promise((r) => setImmediate(r));

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const m of ["0003_tickets.sql", "0004_ticket_purge.sql", "0013_tickets_ip.sql", "0014_cs_members.sql", "0015_tickets_account.sql", "0016_cs_messages.sql", "0017_ticket_message_author.sql", "0019_ticket_handled_to.sql", "0020_ticket_type.sql", "0021_ticket_storage.sql", "0031_ticket_pictures.sql"]) db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  const shim = { db, failOn: null };
  return Object.assign(shim, overSqlite(db, {
    wait: tick, // a macrotask, so concurrent requests interleave
    check: (sql) => { if (shim.failOn && sql.includes(shim.failOn)) throw new Error("D1 down"); },
  }));
}

function setup({ limit = Infinity, resendKey = "re_test", admin = "a".repeat(48) } = {}) {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, ...JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: `mail-${sent.length}` }), { status: 200 });
  };
  let calls = 0;
  const env = {
    DB: d1(), IP_SALT: "salt", RESEND_API_KEY: resendKey, ADMIN_TOKEN: admin, SUPPORT_NOTIFY: "ops@example.com",
    TICKETS_RL: { limit: async () => ({ success: ++calls <= limit }) },
  };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const req = async (path, { method = "GET", body, headers = {} } = {}) => {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`, {
      method, headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }), env, ctx);
    await Promise.all(pending.splice(0));
    return { status: res.status, body: await res.json() };
  };
  const adminReq = (path, opts = {}) => req(path, { ...opts, headers: { authorization: `Bearer ${admin}`, ...opts.headers } });
  return { env, sent, req, adminReq };
}

const ticket = (over = {}) => ({ email: "Pat@Example.com", subject: "Crash on open", message: "It crashed.", ...over });

test("a ticket is created, read and replied to through its secret link, with mail both ways", async () => {
  const { req, adminReq, sent, env } = setup();
  const created = await req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail", app_version: "0.1.0" }) });
  assert.equal(created.status, 200);
  const { token, url, confirmation } = created.body;
  assert.match(token, /^[0-9a-f]{48}$/);
  assert.equal(url, `https://yoke.is/support/t/#${token}`);
  assert.equal(confirmation, true);
  assert.deepEqual(sent.map((m) => m.to[0]), ["ops@example.com", "pat@example.com"]);
  assert.equal(sent[0].reply_to, "pat@example.com");
  assert.ok(sent[1].text.includes(url));

  const headers = { "x-ticket-token": token };
  const view = await req("/api/tickets/thread", { headers });
  assert.equal(view.body.ticket.status, "awaiting_support");
  assert.deepEqual(view.body.ticket.messages.map((m) => [m.role, m.body]), [["user", "It crashed."]]);
  assert.equal(view.body.ticket.email, undefined, "the thread view doesn't echo the email");

  const id = view.body.ticket.id;
  const reply = await adminReq(`/api/admin/tickets/${id}/messages`, { method: "POST", body: { message: "Try 0.1.1." } });
  assert.equal(reply.body.status, "awaiting_user");
  assert.equal(sent.at(-1).to[0], "pat@example.com");
  assert.ok(sent.at(-1).text.includes(url), "an admin reply links back to the thread");

  const userReply = await req("/api/tickets/thread", { method: "POST", headers, body: { message: "Fixed, thanks." } });
  assert.equal(userReply.body.status, "awaiting_support");
  assert.equal(sent.at(-1).to[0], "ops@example.com");

  const full = await adminReq(`/api/admin/tickets/${id}`);
  assert.equal(full.body.ticket.diagnostics, "log tail");
  assert.equal(full.body.ticket.messages.length, 3);
  assert.equal(full.body.ticket.ip_hash, undefined);
  assert.equal((await env.DB.prepare("SELECT ip_hash FROM tickets").first()).ip_hash.length, 64, "only a salted hash is stored");
});

test("a ticket filed as a bug says so to support; any other type is an ordinary ticket", async () => {
  const { req, adminReq, sent } = setup();
  const types = [];
  for (const type of ["bug", undefined, "<b>urgent</b>"]) {
    const { number } = (await req("/api/tickets", { method: "POST", body: ticket({ type }) })).body;
    types.push((await adminReq(`/api/admin/tickets/${number}`)).body.ticket.type);
  }
  assert.deepEqual(types, ["bug", null, null]);
  assert.deepEqual((await adminReq("/api/admin/tickets")).body.tickets.map((t) => t.type), ["bug", null, null]);
  const notices = sent.filter((m) => m.to[0] === "ops@example.com").map((m) => m.text.split(" from ")[0]);
  assert.deepEqual(notices, ["New bug ticket #1", "New ticket #2", "New ticket #3"]);
});

test("the rate limit refuses the sixth POST in a window, before reading the body", async () => {
  const { req } = setup({ limit: 5 });
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await req("/api/tickets", { method: "POST", body: ticket() })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  const limited = await req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": "0".repeat(48) }, body: {} });
  assert.equal(limited.status, 429, "replies share the limit");
});

test("the confirmation has a fixed subject, never the words typed into the form", async () => {
  const { req, sent } = setup();
  await req("/api/tickets", { method: "POST", body: ticket({ subject: "Claim your prize at example.net" }) });
  const ack = sent.find((m) => m.to[0] === "pat@example.com");
  assert.equal(ack.subject, "We've got your ticket");
});

test(`confirmation emails stop after ${ACKS_PER_DAY} per address per day; tickets are still taken`, async () => {
  const { req, sent } = setup();
  const acks = [];
  for (let i = 0; i < ACKS_PER_DAY + 2; i++) acks.push((await req("/api/tickets", { method: "POST", body: ticket() })).body.confirmation);
  assert.deepEqual(acks, [true, true, true, false, false]);
  assert.equal(sent.filter((m) => m.to[0] === "pat@example.com").length, ACKS_PER_DAY);
  assert.equal(sent.filter((m) => m.to[0] === "ops@example.com").length, ACKS_PER_DAY + 2);
});

test("confirmations stop after the daily number from one sender, whatever the address", async () => {
  const { req, sent } = setup();
  const acks = [];
  for (let i = 0; i < ACKS_PER_DAY + 2; i++) acks.push((await req("/api/tickets", { method: "POST", body: ticket({ email: `pat+${i}@example.com` }) })).body.confirmation);
  assert.deepEqual(acks, [true, true, true, false, false]);
  assert.equal(sent.filter((m) => m.to[0].startsWith("pat+")).length, ACKS_PER_DAY);
  const other = await req("/api/tickets", { method: "POST", body: ticket({ email: "sam@example.com" }), headers: { "cf-connecting-ip": "198.51.100.7" } });
  assert.equal(other.body.confirmation, true, "another sender still gets one");
});

test("without a client IP, senders don't share one confirmation cap", async () => {
  const { req } = setup();
  const acks = [];
  for (let i = 0; i < ACKS_PER_DAY + 2; i++) acks.push((await req("/api/tickets", { method: "POST", body: ticket({ email: `p${i}@example.com` }), headers: { "cf-connecting-ip": "" } })).body.confirmation);
  assert.deepEqual(acks, Array(ACKS_PER_DAY + 2).fill(true));
  const same = [];
  for (let i = 0; i < ACKS_PER_DAY + 1; i++) same.push((await req("/api/tickets", { method: "POST", body: ticket(), headers: { "cf-connecting-ip": "" } })).body.confirmation);
  assert.deepEqual(same, [...Array(ACKS_PER_DAY).fill(true), false], "the per-address cap still holds");
});

test("concurrent submissions from one address still get at most the daily confirmations", async () => {
  const { req, sent, env } = setup();
  await Promise.all(Array.from({ length: ACKS_PER_DAY + 3 }, () => req("/api/tickets", { method: "POST", body: ticket() })));
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM tickets").get().n, ACKS_PER_DAY + 3);
  assert.equal(sent.filter((m) => m.to[0] === "pat@example.com").length, ACKS_PER_DAY);
});

test("a failed first-message insert leaves no ticket behind", async () => {
  const { req, env } = setup();
  env.DB.failOn = "INSERT INTO ticket_messages";
  assert.equal((await req("/api/tickets", { method: "POST", body: ticket() })).status, 503);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM tickets").get().n, 0);
});

test("a streamed body with no Content-Length is cut off at the cap", async () => {
  const { env } = setup();
  const chunk = new TextEncoder().encode("x".repeat(16 * 1024));
  let pulled = 0;
  const body = new ReadableStream({ pull: (c) => (++pulled > 50 ? c.close() : c.enqueue(chunk)) });
  const res = await worker.fetch(new Request("https://yoke.is/api/tickets", {
    method: "POST", body, duplex: "half", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
  }), env, { waitUntil() {} });
  assert.equal(res.status, 413);
  assert.ok(pulled < 10, `stopped reading after ${pulled} chunks`);
});

test("bad input, cross-site posts and the honeypot are refused without storing anything", async () => {
  const { req, env, sent } = setup();
  const cases = [
    [{ body: ticket({ email: "nope" }) }, 400, "invalid_email"],
    [{ body: ticket({ message: " " }) }, 400, "subject_and_message_required"],
    [{ body: ticket({ message: "x".repeat(8001) }) }, 413, "message_too_long"],
    [{ body: ticket({ diagnostics: "x".repeat(70000) }) }, 413, "diagnostics_too_long"],
    [{ body: "x".repeat(90 * 1024) }, 413, "too_large"],
    [{ body: "{", }, 400, "invalid_json"],
    [{ body: "a=b", headers: { "content-type": "application/x-www-form-urlencoded" } }, 415, "json_required"],
    [{ body: ticket(), headers: { origin: "https://evil.example" } }, 403, "forbidden"],
  ];
  for (const [opts, status, error] of cases) {
    const r = await req("/api/tickets", { method: "POST", ...opts });
    assert.deepEqual([r.status, r.body.error], [status, error]);
  }
  const bot = await req("/api/tickets", { method: "POST", body: ticket({ website: "http://spam" }) });
  assert.deepEqual(bot.body, { ok: true });
  assert.equal((await env.DB.prepare("SELECT count(*) AS n FROM tickets").first()).n, 0);
  assert.equal(sent.length, 0);
});

test("a wrong or malformed token finds nothing", async () => {
  const { req } = setup();
  await req("/api/tickets", { method: "POST", body: ticket() });
  for (const token of ["", "abc", "f".repeat(48)]) {
    assert.equal((await req("/api/tickets/thread", { headers: { "x-ticket-token": token } })).status, 404);
  }
});

test("admin routes need the exact bearer token, and are off without one", async () => {
  const { req, adminReq } = setup();
  assert.equal((await req("/api/admin/tickets")).status, 401);
  assert.equal((await req("/api/admin/tickets", { headers: { authorization: `Bearer ${"a".repeat(47)}b` } })).status, 401);
  for (const authorization of ["a".repeat(48), `bearer ${"a".repeat(48)}`, `Bearer ${"a".repeat(47)}`, `Bearer ${"a".repeat(49)}`]) {
    assert.equal((await req("/api/admin/tickets", { headers: { authorization } })).status, 401, JSON.stringify(authorization));
  }
  assert.equal((await adminReq("/api/admin/tickets")).status, 200);
  const off = setup({ admin: null });
  assert.equal((await off.req("/api/admin/tickets", { headers: { authorization: "Bearer " } })).status, 503);
});

test("admin can list by status and resolve; a user reply reopens", async () => {
  const { req, adminReq } = setup();
  const { token } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const [{ id }] = (await adminReq("/api/admin/tickets?status=awaiting_support")).body.tickets;
  assert.equal((await adminReq(`/api/admin/tickets/${id}`, { method: "PATCH", body: { status: "done" } })).status, 400);
  await adminReq(`/api/admin/tickets/${id}`, { method: "PATCH", body: { status: "resolved" } });
  assert.equal((await adminReq("/api/admin/tickets?status=resolved")).body.tickets.length, 1);
  await req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": token }, body: { message: "Back again" } });
  const t = (await adminReq(`/api/admin/tickets/${id}`)).body.ticket;
  assert.deepEqual([t.status, t.resolved_at], ["awaiting_support", null]);
});

test("the admin list pages in id order with an after cursor", async () => {
  const { env, adminReq } = setup();
  const add = env.DB.db.prepare(`INSERT INTO tickets (token, email, subject, status, ip_hash, created_at, updated_at)
    VALUES (hex(randomblob(24)), 'p@x.co', ?, ?, 'h', '2026-01-01', '2026-01-01')`);
  for (let i = 1; i <= ADMIN_PAGE + 5; i++) add.run(`t${i}`, i % 2 ? "awaiting_support" : "resolved");
  const first = (await adminReq("/api/admin/tickets")).body;
  assert.equal(first.tickets.length, ADMIN_PAGE);
  assert.equal(first.next, ADMIN_PAGE);
  const second = (await adminReq(`/api/admin/tickets?after=${first.next}`)).body;
  assert.deepEqual([second.tickets.map((t) => t.id), second.next], [[201, 202, 203, 204, 205], null]);
  const open = (await adminReq("/api/admin/tickets?status=awaiting_support")).body;
  assert.deepEqual([open.tickets.length, open.next], [103, null]);
  assert.ok(open.tickets.every((t) => t.status === "awaiting_support"));
});

test("retention clears diagnostics 90 days after resolution and deletes the ticket after a year", async () => {
  const { env } = setup();
  const day = 86400e3, now = Date.parse("2027-06-01T00:00:00Z");
  const add = (id, resolvedDaysAgo, status = "resolved") => {
    const at = resolvedDaysAgo === null ? null : new Date(now - resolvedDaysAgo * day).toISOString();
    env.DB.db.prepare(`INSERT INTO tickets (id, token, email, subject, status, diagnostics, ip_hash, created_at, updated_at, resolved_at)
      VALUES (?, ?, 'p@x.co', 's', ?, 'diag', 'h', '2026-01-01', '2026-01-01', ?)`).run(id, `t${id}`, status, at);
    env.DB.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?, 'user', 'm', '2026-01-01')").run(id);
  };
  add(1, 10); add(2, 91); add(3, 366); add(4, null, "awaiting_support");
  assert.deepEqual(await purgeTickets(env, now), { cleared: 2, deleted: 1 });
  const rows = env.DB.db.prepare("SELECT id, diagnostics FROM tickets ORDER BY id").all().map((r) => [r.id, r.diagnostics]);
  assert.deepEqual(rows, [[1, "diag"], [2, null], [4, "diag"]]);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE ticket_id = 3").get().n, 0);
});

// The log text left on a ticket resolved 90 days ago and `ms` more, before the daily cleanup: once written to, and once put back.
async function logsOnceReopened(ms) {
  const { env, req } = setup();
  const reopen = [(t) => addMessage(env, t, "user", "Again"), (t) => setStatus(env, t, "awaiting_support")];
  const left = [];
  for (const again of reopen) {
    const { number } = (await req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail" }) })).body;
    env.DB.db.prepare("UPDATE tickets SET status = 'resolved', resolved_at = ? WHERE id = ?").run(new Date(Date.now() - 90 * 86400e3 - ms).toISOString(), number);
    await again(await ticketById(env, number));
    const { status, diagnostics } = await ticketById(env, number);
    left.push([status, diagnostics]);
  }
  return left;
}

test("a ticket reopened after its 90 days, before the daily cleanup, loses its diagnostics", async () => {
  assert.deepEqual(await logsOnceReopened(60e3), [["awaiting_support", null], ["awaiting_support", null]]);
});

test("a ticket reopened before its 90 days are up keeps its diagnostics", async () => {
  assert.deepEqual(await logsOnceReopened(-60e3), [["awaiting_support", "log tail"], ["awaiting_support", "log tail"]]);
});

test("the yearly purge never frees the newest ticket's number", async () => {
  const { env, req, adminReq } = setup();
  const db = env.DB.db;
  const make = async () => (await req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail" }) })).body;
  const resolve = () => db.exec("UPDATE tickets SET status = 'resolved', resolved_at = '2026-01-01T00:00:00.000Z' WHERE status <> 'deleted'");
  const rows = () => db.prepare("SELECT id, token, email, subject, status FROM tickets ORDER BY id").all().map((r) => Object.values(r));
  const bare = (id) => [id, `deleted-${id}`, "", "", "deleted"];
  assert.deepEqual(await purgeTickets(env), { cleared: 0, deleted: 0 }, "with no ticket at all");
  await make(); await make();
  const { token } = await make();
  resolve();
  assert.deepEqual(await purgeTickets(env, Date.parse("2027-06-01")), { cleared: 3, deleted: 3 });
  assert.deepEqual(rows(), [bare(3)], "only the newest leaves a row, with nothing of the ticket in it");
  assert.deepEqual([count(env, "ticket_messages"), stored(env)], [0, 512]);
  assert.equal((await adminReq("/api/admin/tickets/3")).status, 404);
  assert.equal((await req("/api/tickets/thread", { headers: { "x-ticket-token": token } })).status, 404);

  assert.equal((await make()).number, 4);
  assert.deepEqual(await purgeTickets(env, Date.parse("2027-06-02")), { cleared: 0, deleted: 0 });
  assert.equal(count(env, "tickets"), 2, "a purge that takes nothing adds nothing");
  resolve();
  assert.equal((await make()).number, 5);
  assert.deepEqual(await purgeTickets(env, Date.parse("2027-06-03")), { cleared: 1, deleted: 1 });
  assert.deepEqual(rows().map((r) => [r[0], r[4]]), [[3, "deleted"], [5, "awaiting_support"]], "with a newer ticket no row is needed");
});

test("a ticket made while the purge runs keeps its own row", async () => {
  const { env, req } = setup();
  await req("/api/tickets", { method: "POST", body: ticket() });
  env.DB.db.exec("UPDATE tickets SET status = 'resolved', resolved_at = '2026-01-01T00:00:00.000Z'");
  const { batch } = env.DB;
  let made;
  env.DB.batch = async (stmts) => {
    env.DB.batch = batch;
    made = (await req("/api/tickets", { method: "POST", body: ticket() })).body.number;
    return batch(stmts);
  };
  assert.equal((await purgeTickets(env, Date.parse("2027-06-01"))).deleted, 1);
  assert.deepEqual(env.DB.db.prepare("SELECT id, status FROM tickets").all().map((r) => [r.id, r.status]), [[made, "awaiting_support"]]);
});

test("without RESEND_API_KEY a ticket is still taken and no mail is attempted", async () => {
  const { req, sent } = setup({ resendKey: null });
  const r = await req("/api/tickets", { method: "POST", body: ticket() });
  assert.deepEqual([r.status, r.body.confirmation], [200, false]);
  assert.equal(sent.length, 0);
});

test("the daily cron runs the purge, at most once a day; ticket requests don't", async () => {
  const { env, req } = setup();
  const daily = async () => {
    const pending = [];
    await worker.scheduled({ cron: DIGEST_CRON }, env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
  };
  const insertOld = () => env.DB.db.prepare(`INSERT INTO tickets (token, email, subject, status, ip_hash, created_at, updated_at, resolved_at)
    VALUES (hex(randomblob(8)), 'p@x.co', 's', 'resolved', 'h', '2020-01-01', '2020-01-01', '2020-01-01')`).run();
  const count = () => env.DB.db.prepare("SELECT count(*) AS n FROM tickets WHERE email = 'p@x.co'").get().n;
  insertOld();
  await req("/api/tickets/thread", { headers: { "x-ticket-token": "0".repeat(48) } });
  assert.equal(count(), 1, "a ticket request doesn't purge");
  await daily();
  assert.equal(count(), 0, "the first daily run purges");
  insertOld();
  await daily();
  assert.equal(count(), 1, "a second run the same day doesn't");
  const run = Date.now();
  assert.equal(await maybePurge(env, run + 3600e3), null, "an hour later is too soon");
  assert.notEqual(await maybePurge(env, run + 86400e3 - 60e3), null, "a cron a minute earlier than yesterday's still runs");
  const tomorrow = run + 2 * 86400e3;
  insertOld();
  const [first, second] = await Promise.all([maybePurge(env, tomorrow), maybePurge(env, tomorrow)]);
  assert.deepEqual([first?.deleted, second], [1, null], "two concurrent claims: exactly one purges");
});

test("hidden ticket forms stay hidden despite the form's display: grid", () => {
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.ticket-form\[hidden\]\s*\{\s*display:\s*none;?\s*\}/);
  const thread = readFileSync(new URL("../public/support/t/index.html", import.meta.url), "utf8");
  assert.match(thread, /<form id="reply-form" class="ticket-form" hidden>/);
});

// Stores tickets until `free` bytes are left under `limit`, as the site counts them (migrations/0021_ticket_storage.sql).
const fill = (env, limit, free = 0) => {
  env.DB.db.prepare(`INSERT INTO tickets (token, email, subject, diagnostics, ip_hash, created_at, updated_at)
    VALUES (hex(randomblob(24)), 'a@b.co', 's', zeroblob(?), 'h', '2026-01-01', '2026-01-01')`).run(limit - free - 8192 - stored(env));
};
const stored = (env) => env.DB.db.prepare("SELECT bytes FROM ticket_storage").get().bytes;
const quietly = async (run) => {
  const [real, lines] = [console.error, []];
  console.error = (...a) => lines.push(a.join(" "));
  try { return { ...(await run()), lines }; } finally { console.error = real; }
};
const count = (env, table) => env.DB.db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

test("past the first storage limit a ticket keeps its message, loses its diagnostics, and both people are told", async () => {
  const { env, req, adminReq, sent } = setup();
  fill(env, STORE.diagnostics, 1);
  assert.equal(stored(env), STORE.diagnostics - 1);
  const last = await req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail" }) });
  assert.equal(last.body.diagnostics_dropped, undefined);
  assert.equal((await adminReq(`/api/admin/tickets/${last.body.number}`)).body.ticket.diagnostics, "log tail");
  sent.length = 0;
  const r = await quietly(() => req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail", app_version: "0.1.0", os: "macOS 27.3, Apple M4" }) }));
  assert.equal(r.status, 200);
  assert.equal(r.body.diagnostics_dropped, true);
  assert.deepEqual(r.lines, ["ticket storage is nearly full: kept a ticket without its diagnostics"]);
  const { ticket: kept } = (await adminReq(`/api/admin/tickets/${r.body.number}`)).body;
  assert.deepEqual([kept.diagnostics, kept.app_version, kept.os], [null, "0.1.0", "macOS 27.3, Apple M4"]);
  assert.deepEqual(kept.messages.map((m) => m.body), ["It crashed."]);
  assert.equal(sent.length, 2);
  for (const m of sent) assert.match(m.text, /no room/i);
  const [ack] = sent.filter((m) => m.subject === "We've got your ticket");
  assert.match(ack.text, /\n\nWe had no room to store the log you attached, so it was left out\. Everything else you sent was kept\.\n\n/);
  assert.doesNotMatch(sent[0].text, /Diagnostics attached/);
  const plain = await quietly(() => req("/api/tickets", { method: "POST", body: ticket() }));
  assert.deepEqual([plain.status, plain.body.diagnostics_dropped, plain.lines.length], [200, undefined, 0]);
});

test("a ticket made with exactly the first limit stored loses its diagnostics", async () => {
  const { env, req } = setup();
  fill(env, STORE.diagnostics);
  assert.equal(stored(env), STORE.diagnostics);
  const r = await quietly(() => req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail" }) }));
  assert.deepEqual([r.status, r.body.diagnostics_dropped], [200, true]);
});

test("past the last storage limit new tickets and replies are refused with an address to write to; support still answers", async () => {
  const { env, req, adminReq, sent } = setup();
  const { token, number } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  await adminReq(`/api/admin/tickets/${number}`, { method: "PATCH", body: { status: "resolved" } });
  fill(env, STORE.all);
  sent.length = 0;
  const [tickets, messages] = [count(env, "tickets"), count(env, "ticket_messages")];
  const headers = { "x-ticket-token": token };
  for (const [path, init] of [["/api/tickets", { body: ticket() }], ["/api/tickets/thread", { headers, body: { message: "Still broken." } }]]) {
    const r = await quietly(() => req(path, { method: "POST", ...init }));
    assert.deepEqual([r.status, r.body], [503, { ok: false, error: "tickets_full", email: "hello@yoke.is" }], path);
    assert.deepEqual(r.lines, ["ticket storage is full: refused a ticket or reply"], path);
  }
  assert.deepEqual([count(env, "tickets"), count(env, "ticket_messages"), sent.length], [tickets, messages, 0]);
  assert.equal((await req("/api/tickets/thread", { headers })).body.ticket.status, "resolved", "a refused reply doesn't reopen the ticket");
  assert.equal((await adminReq(`/api/admin/tickets/${number}/messages`, { method: "POST", body: { message: "Hi." } })).body.status, "awaiting_user");
});

test("the storage limit counts messages, and is checked in the same statement as the insert", async () => {
  const { env, req } = setup();
  fill(env, STORE.all, 1);
  const all = await quietly(async () => ({ r: await Promise.all(Array.from({ length: 5 }, () => req("/api/tickets", { method: "POST", body: ticket() }))) }));
  assert.deepEqual(all.r.map((x) => x.status).sort(), [200, 503, 503, 503, 503]);
  const other = setup();
  const { token } = (await other.req("/api/tickets", { method: "POST", body: ticket() })).body;
  const reply = () => quietly(() => other.req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": token }, body: { message: "x" } }));
  other.env.DB.db.exec("UPDATE tickets SET status = 'resolved', resolved_at = '2026-01-01'");
  other.env.DB.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (1, 'admin', zeroblob(?), '2026-01-01')").run(STORE.all - 2304 - stored(other.env) - 1);
  const last = await reply();
  assert.deepEqual([last.status, last.body.status], [200, "awaiting_support"]);
  assert.equal(other.env.DB.db.prepare("SELECT status FROM tickets").get().status, "awaiting_support", "the reply that reaches the limit still reopens its ticket");
  assert.equal((await reply()).status, 503);
});

// Pads ticket `id`'s diagnostics until its sender's tickets take `bytes`, given that they take `now` already.
const pad = (env, id, bytes, now) => env.DB.db.prepare(
  "UPDATE tickets SET diagnostics = zeroblob(?1 + coalesce(octet_length(diagnostics), 0)) WHERE id = ?2").run(bytes - now, id);
// What a ticket() takes: its row, its message's row and "It crashed.".
const ONE = 8192 + 2304 + 11;

test("one sender's tickets take only their share; everyone else's are kept", async () => {
  const { env, req, adminReq, sent } = setup();
  const post = (ip, over) => quietly(() => req("/api/tickets", { method: "POST", headers: { "cf-connecting-ip": ip }, body: ticket(over) }));
  const [mine, others] = ["2001:db8:0:7::1", "2001:db8:0:8::1"];
  const { token, number } = (await post(mine)).body;
  const theirs = (await post(others)).body;
  const reply = (t, ip) => quietly(() => req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": t, "cf-connecting-ip": ip }, body: { message: "More." } }));

  pad(env, number, SHARE.diagnostics - 1, ONE);
  assert.equal((await post(mine, { diagnostics: "log" })).body.diagnostics_dropped, undefined, "one byte below the first step");
  env.DB.db.prepare("DELETE FROM tickets WHERE id > ?1").run(theirs.number);
  pad(env, number, SHARE.diagnostics, SHARE.diagnostics - 1);
  const bare = await post(mine, { diagnostics: "log" });
  assert.deepEqual([bare.status, bare.body.diagnostics_dropped, bare.lines], [200, true, ["one sender's share of ticket storage is nearly full: kept a ticket without its diagnostics"]]);
  assert.match(sent.at(-1).text, /no room/i);
  assert.equal((await post(others, { diagnostics: "log" })).body.diagnostics_dropped, undefined);

  // Support's answers don't use up the sender's share.
  env.DB.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?1, 'admin', zeroblob(?2), '2026-01-01')").run(number, SHARE.all);
  pad(env, number, SHARE.all - 1, SHARE.diagnostics + ONE);
  await adminReq(`/api/admin/tickets/${number}`, { method: "PATCH", body: { status: "resolved" } });
  sent.length = 0;
  const last = await Promise.all(Array.from({ length: 4 }, () => reply(token, mine)));
  assert.deepEqual(last.map((r) => r.status).sort(), [200, 503, 503, 503], "the last one that fits, even at the same moment");
  assert.equal(sent.length, 1);
  await adminReq(`/api/admin/tickets/${number}`, { method: "PATCH", body: { status: "resolved" } });
  const [tickets, messages] = [count(env, "tickets"), count(env, "ticket_messages")];
  const refused = [503, { ok: false, error: "tickets_full", email: "hello@yoke.is" }];
  // The /64 counts, and a reply counts for whoever made the ticket, wherever it comes from.
  for (const r of [await post(mine), await post("2001:db8:0:7:ffff::2"), await reply(token, mine), await reply(token, others)]) {
    assert.deepEqual([r.status, r.body, r.lines], [...refused, ["one sender's share of ticket storage is full: refused a ticket or reply"]]);
  }
  assert.deepEqual([count(env, "tickets"), count(env, "ticket_messages"), sent.length], [tickets, messages, 1]);
  assert.equal(env.DB.db.prepare("SELECT status FROM tickets WHERE id = ?1").get(number).status, "resolved", "a refused reply doesn't reopen the ticket");
  assert.equal((await adminReq(`/api/admin/tickets/${number}/messages`, { method: "POST", body: { message: "Hi." } })).status, 200, "support still answers");
  assert.equal((await post(others)).status, 200);
  assert.equal((await reply(theirs.token, others)).status, 200);

  // Room comes back as their tickets go.
  await adminReq(`/api/admin/tickets/${number}`, { method: "DELETE" });
  assert.equal((await post(mine)).status, 200);
});

// Adds `n` messages to a ticket, straight into the database.
const write = (env, id, role, n) => env.DB.db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
  INSERT INTO ticket_messages (ticket_id, role, body, created_at) SELECT ?2, ?3, ?3 || ' ' || i, '2026-01-01' FROM n`).run(n, id, role);

test("one ticket takes so many messages from its person, then says where to write; support still answers", async () => {
  const { env, req, adminReq, sent } = setup();
  const { token, number } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  write(env, number, "user", PERSON_MESSAGES - 2);
  write(env, number, "admin", 5);
  await adminReq(`/api/admin/tickets/${number}`, { method: "PATCH", body: { status: "resolved" } });
  sent.length = 0;
  const reply = () => req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": token }, body: { message: "Still broken." } });
  const all = await Promise.all(Array.from({ length: 5 }, reply));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409, 409, 409], "the last one that fits, even at the same moment");
  assert.equal(sent.length, 1);
  await adminReq(`/api/admin/tickets/${number}`, { method: "PATCH", body: { status: "resolved" } });
  assert.deepEqual(await reply(), { status: 409, body: { ok: false, error: "ticket_full", email: "hello@yoke.is" } });
  assert.equal(env.DB.db.prepare("SELECT status FROM tickets WHERE id = ?").get(number).status, "resolved", "a refused reply doesn't reopen the ticket");
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE role = 'user'").get().n, PERSON_MESSAGES);
  assert.equal((await adminReq(`/api/admin/tickets/${number}/messages`, { method: "POST", body: { message: "Hi." } })).status, 200);
  assert.equal((await req("/api/tickets", { method: "POST", body: ticket() })).status, 200, "another ticket is unaffected");
});

test("a ticket is read by its newest messages, oldest of them first, and says when older ones are left out", async () => {
  const { env, req, adminReq } = setup();
  const { token, number } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  write(env, number, "admin", THREAD_MAX - 1);
  const read = async () => [await req("/api/tickets/thread", { headers: { "x-ticket-token": token } }), await adminReq(`/api/admin/tickets/${number}`)].map((r) => r.body.ticket);
  for (const t of await read()) {
    assert.deepEqual([t.messages.length, t.messages[0].body, t.messages.at(-1).body, t.older], [THREAD_MAX, "It crashed.", `admin ${THREAD_MAX - 1}`, false]);
  }
  write(env, number, "user", 1);
  for (const t of await read()) {
    assert.deepEqual([t.messages.length, t.messages[0].body, t.messages.at(-1).body, t.older], [THREAD_MAX, "admin 1", "user 1", true]);
  }
  // The database is asked for no more than that, however long the ticket is.
  write(env, number, "user", 50);
  const { prepare } = env.DB;
  const given = [];
  env.DB.prepare = (sql) => {
    const s = prepare(sql);
    return !/FROM ticket_messages/.test(sql) ? s : { ...s, bind: (...a) => ({ all: async () => {
      const r = await s.bind(...a).all();
      given.push(r.results.length);
      return r;
    } }) };
  };
  await read();
  env.DB.prepare = prepare;
  assert.deepEqual(given, [THREAD_MAX + 1, THREAD_MAX + 1]);
});

test("reading a ticket has its own rate limit, apart from sending", async () => {
  const { env, req } = setup({ limit: 1 });
  const keys = [];
  env.THREAD_RL = { limit: async ({ key }) => ({ success: keys.push(key) <= 4 }) };
  const { token } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const read = () => req("/api/tickets/thread", { headers: { "x-ticket-token": token } });
  assert.deepEqual([(await read()).status, (await read()).status], [200, 200], "reads don't use up the allowance for sending");
  const { prepare } = env.DB;
  env.DB.prepare = () => assert.fail("a refused read touches no table");
  const r = await read();
  env.DB.prepare = prepare;
  assert.deepEqual([r.status, r.body.error], [429, "rate_limited"]);
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const limit = Number(/\[\[ratelimits\]\]\nname = "THREAD_RL"\nnamespace_id = "\d+"\nsimple = \{ limit = (\d+), period = 60 \}/.exec(toml)?.[1]);
  assert.equal(limit, 60);
});

test("one ticket's reads are counted together, whoever sends them, and another ticket's apart", async () => {
  const { env, req } = setup();
  const seen = new Map();
  env.THREAD_RL = { limit: async ({ key }) => (seen.set(key, (seen.get(key) ?? 0) + 1), { success: seen.get(key) <= 3 }) };
  const [a, b] = [(await req("/api/tickets", { method: "POST", body: ticket() })).body, (await req("/api/tickets", { method: "POST", body: ticket() })).body];
  const read = async (t, n) => (await req("/api/tickets/thread", { headers: { "x-ticket-token": t.token, "cf-connecting-ip": `203.0.113.${n}` } })).status;
  assert.deepEqual([await read(a, 1), await read(a, 2), await read(a, 3), await read(a, 4)], [200, 200, 200, 429]);
  assert.equal(await read(b, 5), 200);
  assert.ok(![...seen.keys()].some((k) => k.includes(a.token)), "the secret link isn't handed to the limiter");
});

test("without a reading limit in its settings, a copy of the site doesn't count reads as sending", async () => {
  const { req } = setup({ limit: 2 });
  const { token } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const headers = { "x-ticket-token": token };
  for (let i = 0; i < 4; i++) assert.equal((await req("/api/tickets/thread", { headers })).status, 200);
  assert.equal((await req("/api/tickets/thread", { method: "POST", headers, body: { message: "Hi." } })).status, 200);
});

test("reading a ticket gives at most so many bytes of text, and says older messages are left out", async () => {
  const { env, req } = setup();
  const { token, number } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const size = 8000 * 3, fit = Math.floor(THREAD_BYTES / size);
  const add = () => env.DB.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?, 'user', ?, '2026-01-01')").run(number, "語".repeat(8000));
  const read = async () => (await req("/api/tickets/thread", { headers: { "x-ticket-token": token } })).body.ticket;
  for (let i = 0; i < fit; i++) add();
  let t = await read();
  assert.deepEqual([t.messages.length, t.messages[0].body, t.older], [fit + 1, "It crashed.", false]);
  assert.deepEqual(Object.keys(t.messages[0]), ["role", "body", "created_at"]);
  add();
  t = await read();
  assert.deepEqual([t.messages.length, t.older], [fit, true]);
  assert.ok(t.messages.every((m) => m.body.length === 8000));
});

test("a body that isn't valid UTF-8 is refused, and other alphabets are kept as written", async () => {
  const { env, req } = setup();
  const message = "Не открывается 日本語 🙂";
  const bad = Buffer.concat([Buffer.from('{"email":"a@b.co","subject":"s","message":"'), Buffer.from([0xff, 0xfe]), Buffer.from('"}')]);
  const res = await worker.fetch(new Request("https://yoke.is/api/tickets", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" }, body: bad,
  }), env, { waitUntil() {} });
  assert.deepEqual([res.status, (await res.json()).error], [400, "invalid_json"]);
  assert.equal(count(env, "tickets"), 0);
  assert.equal((await req("/api/tickets", { method: "POST", body: ticket({ message }) })).status, 200);
  assert.equal(env.DB.db.prepare("SELECT body FROM ticket_messages").get().body, message);
});

test("the stored total follows every change, and the API can delete a ticket to make room", async () => {
  const { env, req, adminReq } = setup();
  const db = env.DB.db;
  // The total from scratch, by the migration's own count.
  const recount = () => {
    const kept = stored(env);
    db.exec("DELETE FROM ticket_storage");
    db.exec(readFileSync(new URL("../migrations/0021_ticket_storage.sql", import.meta.url), "utf8"));
    assert.equal(stored(env), kept);
    return kept;
  };
  assert.equal(recount(), 0);
  const make = async (over) => (await req("/api/tickets", { method: "POST", body: ticket(over) })).body;
  const [a, b] = [await make({ diagnostics: "é\0log", message: "日本\0語" }), await make()];
  assert.equal(recount(), 2 * (8192 + 2304) + 6 + 10 + "It crashed.".length);
  await req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": a.token }, body: { message: "ы" } });
  await adminReq(`/api/admin/tickets/${b.number}/messages`, { method: "POST", body: { message: "Hi." } });
  assert.equal(recount(), 2 * 8192 + 4 * 2304 + 6 + 10 + 11 + 2 + 3);
  db.exec("UPDATE tickets SET status = 'resolved', resolved_at = '2026-01-01T00:00:00.000Z'");
  await purgeTickets(env, Date.parse("2026-05-01"));
  assert.equal(recount(), 2 * 8192 + 4 * 2304 + 10 + 11 + 2 + 3, "diagnostics purged");

  fill(env, STORE.all);
  assert.equal((await quietly(() => req("/api/tickets", { method: "POST", body: ticket() }))).status, 503);
  const big = db.prepare("SELECT max(id) AS id FROM tickets").get().id;
  assert.equal((await req(`/api/admin/tickets/${big}`, { method: "DELETE" })).status, 401);
  assert.equal((await adminReq(`/api/admin/tickets/${big}`, { method: "DELETE" })).status, 200);
  assert.equal((await adminReq(`/api/admin/tickets/${a.number}`, { method: "DELETE" })).status, 200);
  assert.equal((await req("/api/tickets/thread", { headers: { "x-ticket-token": a.token } })).status, 404);
  assert.equal(recount(), 2 * 512 + 8192 + 2 * 2304 + 11 + 3);
  assert.equal((await req("/api/tickets", { method: "POST", body: ticket() })).status, 200);
  await purgeTickets(env, Date.parse("2027-05-01"));
  assert.equal(recount(), 2 * 512 + 8192 + 2304 + 11, "only the unresolved ticket and the deleted ones' numbers are left");
});

test("a deleted ticket keeps its number and nothing else, and every route treats it as gone", async () => {
  const { env, req, adminReq, sent } = setup();
  const db = env.DB.db;
  const kept = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const t = (await req("/api/tickets", { method: "POST", body: ticket({ diagnostics: "log tail", app_version: "1.2", os: "macOS" }) })).body;
  db.prepare("UPDATE tickets SET user_id = 'user_pat', issuer = 'https://clerk.yoke.is' WHERE id = ?").run(t.number);
  sent.length = 0;
  const path = `/api/admin/tickets/${t.number}`;
  assert.equal((await adminReq(path, { method: "DELETE" })).status, 200);
  const { created_at, updated_at, ...row } = db.prepare("SELECT * FROM tickets WHERE id = ?").get(t.number);
  assert.deepEqual({ ...row }, { id: t.number, token: `deleted-${t.number}`, email: "", subject: "", status: "deleted", source: "web", app_version: null,
    os: null, diagnostics: null, acked: 0, ip_hash: "", resolved_at: null, user_id: null, issuer: null, handled_to: null, handled_before: null, type: null });
  assert.equal(db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE ticket_id = ?").get(t.number).n, 0);

  for (const [what, r] of Object.entries({
    get: await adminReq(path),
    patch: await adminReq(path, { method: "PATCH", body: { status: "resolved" } }),
    reply: await adminReq(`${path}/messages`, { method: "POST", body: { message: "Hi." } }),
    again: await adminReq(path, { method: "DELETE" }),
    link: await req("/api/tickets/thread", { headers: { "x-ticket-token": t.token } }),
    answer: await req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": t.token }, body: { message: "Hello?" } }),
    stub: await req("/api/tickets/thread", { headers: { "x-ticket-token": row.token } }),
  })) assert.deepEqual([r.status, r.body.error], [404, "not_found"], what);
  assert.equal((await adminReq(`/api/admin/tickets/${kept.number}`, { method: "PATCH", body: { status: "deleted" } })).status, 400);
  assert.deepEqual((await adminReq("/api/admin/tickets")).body.tickets.map((x) => x.id), [kept.number]);
  assert.equal(sent.length, 0);

  await purgeTickets(env, Date.parse("2099-01-01"));
  assert.equal((await req("/api/tickets", { method: "POST", body: ticket() })).body.number, t.number + 1, "the number isn't given out again");
});

test("two deletes of one ticket at the same moment leave one row, counted once", async () => {
  const { env, req, adminReq } = setup();
  const { number } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const both = await Promise.all([1, 2].map(() => adminReq(`/api/admin/tickets/${number}`, { method: "DELETE" })));
  assert.deepEqual(both.map((r) => r.status), [200, 200], "both found the ticket before either deleted it");
  assert.deepEqual([count(env, "tickets"), stored(env)], [1, 512]);
});

test("a ticket deleted before its confirmation is claimed sends none", async () => {
  const { env, req, sent } = setup();
  const { prepare } = env.DB;
  env.DB.prepare = (sql) => {
    if (/SET acked = 1/.test(sql)) env.DB.db.exec("DELETE FROM tickets; INSERT INTO tickets (id, token, email, subject, status, ip_hash, created_at, updated_at) VALUES (1, 'gone', '', '', 'deleted', '', 'x', 'x')");
    return prepare(sql);
  };
  assert.equal((await req("/api/tickets", { method: "POST", body: ticket() })).body.confirmation, false);
  assert.deepEqual(sent.map((m) => m.to), [["ops@example.com"]], "only support's own notice went out");
});

test("a ticket deleted while a reply or a status change is on its way takes neither, and nobody is mailed", async () => {
  const { env, req, adminReq, sent } = setup();
  const db = env.DB.db;
  const { prepare } = env.DB;
  for (const act of [
    (t) => adminReq(`/api/admin/tickets/${t.number}/messages`, { method: "POST", body: { message: "Hi." } }),
    (t) => adminReq(`/api/admin/tickets/${t.number}`, { method: "PATCH", body: { status: "resolved" } }),
    (t) => req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": t.token }, body: { message: "Hello?" } }),
  ]) {
    const t = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
    sent.length = 0;
    // The request has found the ticket; the delete lands before its first write.
    let gone;
    env.DB.prepare = (sql) => {
      if (/^UPDATE tickets SET status/.test(sql) && !gone) {
        env.DB.prepare = prepare;
        db.prepare("DELETE FROM tickets WHERE id = ?").run(t.number);
        gone = db.prepare("INSERT INTO tickets (id, token, email, subject, status, ip_hash, created_at, updated_at) VALUES (?, 'gone' || ?1, '', '', 'deleted', '', 'x', 'x')").run(t.number);
      }
      return prepare(sql);
    };
    const r = await act(t);
    env.DB.prepare = prepare;
    assert.ok(gone, "the delete landed in between");
    assert.deepEqual([r.status, r.body.error], [404, "not_found"], String(act));
    assert.equal(db.prepare("SELECT status FROM tickets WHERE id = ?").get(t.number).status, "deleted");
    assert.equal(db.prepare("SELECT count(*) AS n FROM ticket_messages WHERE ticket_id = ?").get(t.number).n, 0);
    assert.equal(sent.length, 0);
  }
});
