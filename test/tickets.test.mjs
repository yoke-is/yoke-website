// Run: node --test test/*.test.mjs. Tickets run against real SQLite (node:sqlite) with the real
// migration, behind a small D1-shaped shim; the rate limiter and Resend are faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { ACKS_PER_DAY, ADMIN_PAGE, LINKS_PER_DAY, maybePurge, purgeTickets } from "../src/tickets.js";
import { DIGEST_CRON } from "../src/digest.js";

const tick = () => new Promise((r) => setImmediate(r));

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const m of ["0003_tickets.sql", "0004_ticket_purge.sql", "0013_tickets_ip.sql", "0014_cs_members.sql", "0015_tickets_account.sql", "0016_cs_messages.sql", "0017_ticket_message_author.sql", "0019_ticket_handled_to.sql", "0027_ticket_link_replaced.sql"]) db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  const shim = { db, failOn: null };
  const exec = (sql, args) => {
    if (shim.failOn && sql.includes(shim.failOn)) throw new Error("D1 down");
    if (/RETURNING|^\s*SELECT/i.test(sql)) return { results: db.prepare(sql).all(...args), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } };
  };
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    // Each statement waits a macrotask first, like a network round trip, so concurrent requests interleave.
    first: async () => (await tick(), db.prepare(sql).get(...args) ?? null),
    all: async () => (await tick(), exec(sql, args)),
    run: async () => (await tick(), exec(sql, args)),
  });
  // Like D1, a batch is one transaction.
  shim.prepare = (sql) => stmt(sql);
  shim.batch = async (stmts) => {
    await tick();
    db.exec("BEGIN");
    try {
      const out = stmts.map((s) => exec(s.sql, s.args));
      db.exec("COMMIT");
      return out;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  };
  return shim;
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

const LINK = /https:\/\/yoke\.is\/support\/t\/#([0-9a-f]{48})/;
const replace = (req, token) => req("/api/tickets/link", { method: "POST", headers: { "x-ticket-token": token } });
const read = async (req, token) => (await req("/api/tickets/thread", { headers: { "x-ticket-token": token } })).status;

test("a replaced ticket link is refused, and the new one goes only to the ticket's address", async () => {
  const { req, adminReq, sent } = setup();
  const { token: old, number } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  sent.length = 0;
  assert.deepEqual(await replace(req, old), { status: 200, body: { ok: true } }, "whoever asked isn't told the new link");
  assert.deepEqual(sent.map((m) => [m.to, m.subject]), [[["pat@example.com"], "Your ticket has a new link"]]);
  const token = LINK.exec(sent[0].text)[1];
  assert.notEqual(token, old);

  assert.equal(await read(req, old), 404);
  const reply = (t) => req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": t }, body: { message: "Me again" } });
  assert.equal((await reply(old)).status, 404, "nor can the old link reply");
  assert.equal((await replace(req, old)).status, 404, "nor replace the new one");
  assert.equal(await read(req, token), 200);
  assert.equal((await reply(token)).status, 200);
  await adminReq(`/api/admin/tickets/${number}/messages`, { method: "POST", body: { message: "Hello" } });
  assert.equal(LINK.exec(sent.at(-1).text)[1], token, "support's next reply carries the new link");
});

test("a ticket link keeps working when the email with its new one can't be sent", async () => {
  const { req } = setup();
  const { token } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  for (const fail of [async () => new Response("{}", { status: 500 }), async () => { throw new Error("network"); }]) {
    globalThis.fetch = fail;
    assert.deepEqual(await replace(req, token), { status: 503, body: { ok: false, error: "mail_failed" } });
    assert.equal(await read(req, token), 200);
  }
  const noMail = setup({ resendKey: "" });
  const made = (await noMail.req("/api/tickets", { method: "POST", body: ticket() })).body.token;
  assert.equal((await replace(noMail.req, made)).status, 503);
  assert.equal(await read(noMail.req, made), 200);
});

test("two requests at once replace a ticket link once, with one email", async () => {
  const { req, sent } = setup();
  const { token } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  sent.length = 0;
  const codes = (await Promise.all([replace(req, token), replace(req, token)])).map((r) => r.status);
  assert.deepEqual(codes.sort(), [200, 404]);
  assert.equal(sent.length, 1);
  assert.equal(await read(req, LINK.exec(sent[0].text)[1]), 200);
});

test("replacing links can't flood an address: three tickets a day for one address, and for one sender", async () => {
  assert.equal(LINKS_PER_DAY, 3);
  for (const [what, email, ip] of [["address", () => "pat@example.com", (i) => `203.0.113.${i}`], ["sender", (i) => `pat+${i}@example.com`, () => "203.0.113.9"]]) {
    const { req, sent, env } = setup();
    const tokens = [];
    for (let i = 0; i < 4; i++) tokens.push((await req("/api/tickets", { method: "POST", body: ticket({ email: email(i) }), headers: { "cf-connecting-ip": ip(i) } })).body.token);
    sent.length = 0;
    const codes = [];
    for (const t of tokens) codes.push((await replace(req, t)).status);
    assert.deepEqual(codes, [200, 200, 200, 429], what);
    assert.equal(sent.length, 3, what);
    assert.equal(await read(req, tokens[3]), 200, "the refused one keeps its link");
    assert.equal((await replace(req, LINK.exec(sent[0].text)[1])).status, 200, "a ticket already counted can be replaced again");
    env.DB.db.exec("UPDATE tickets SET link_replaced_at = '2020-01-01T00:00:00.000Z' WHERE link_replaced_at IS NOT NULL");
    assert.equal((await replace(req, tokens[3])).status, 200, "a day later it can be");
  }
});

test("replacing a ticket link is refused from another site and past the rate limit", async () => {
  const { req } = setup({ limit: 2 });
  const { token } = (await req("/api/tickets", { method: "POST", body: ticket() })).body;
  const from = (origin) => req("/api/tickets/link", { method: "POST", headers: { "x-ticket-token": token, origin } });
  assert.equal((await from("https://evil.example")).status, 403);
  assert.equal((await replace(req, "nope")).status, 404);
  assert.equal((await replace(req, token)).status, 429);
  assert.equal((await req("/api/tickets/link", { headers: { "x-ticket-token": token } })).status, 405);
  assert.equal(await read(req, token), 200);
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
