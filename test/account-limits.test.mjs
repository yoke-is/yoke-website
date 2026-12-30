// The two lists a signed-in account can ask for, /api/support/my-tickets and /api/support/ticket-updates:
// how often, and how much of the tickets table each reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MY_TICKETS_MAX, UPDATES_LOOK } from "../src/support.js";
import worker from "../src/worker.js";
import { LIVE, setup } from "./support-env.mjs";

const LISTS = ["/api/support/my-tickets", "/api/support/ticket-updates"];
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString();

// `count` tickets with one message each, the last the newest change; made by Mark, or signed out to `email`.
function fill(s, count, { email = "typed@example.com", user = "user_mark", role = "user", from = 2 } = {}) {
  const ids = [];
  const ticket = s.db.prepare("INSERT INTO tickets (token, email, subject, ip_hash, created_at, updated_at, user_id, issuer) VALUES (?, ?, ?, 'h', ?, ?, ?, ?) RETURNING id");
  const message = s.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?, ?, 'Hi.', ?)");
  const start = Date.parse(day(from));
  for (let i = 0; i < count; i++) {
    const at = new Date(start + i * 1000).toISOString();
    const { id } = ticket.get(`${email}-${user}-${from}-${i}`, email, `T${i}`, at, at, user, user && LIVE);
    message.run(id, role, at);
    ids.push(id);
  }
  return ids;
}

// The plan of every statement a request runs on the tickets table.
async function plans(s, path, token) {
  const ran = [];
  const { prepare } = s.env.DB;
  const note = (sql, st) => ({ ...st, bind: (...args) => (ran.push([sql, args]), prepare(sql).bind(...args)) });
  s.env.DB.prepare = (sql) => note(sql, prepare(sql));
  const r = await s.req(path, { token });
  s.env.DB.prepare = prepare;
  assert.equal(r.status, 200);
  return ran.filter(([sql]) => /FROM tickets/.test(sql)).map(([sql, args]) => ({ sql, plan: s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) }));
}

test("both lists count together for one account, wherever it asks from, and apart from every other account", async () => {
  const s = setup();
  const seen = new Map();
  s.env.ACCOUNT_RL = { limit: async ({ key }) => (seen.set(key, (seen.get(key) ?? 0) + 1), { success: seen.get(key) <= 2 }) };
  const ask = async (path, token, ip) => (await s.req(path, { token, headers: { "cf-connecting-ip": ip } })).status;
  assert.deepEqual([await ask(LISTS[0], "tok-mark", "203.0.113.1"), await ask(LISTS[1], "tok-mark", "203.0.113.2")], [200, 200]);
  for (const path of LISTS) {
    assert.deepEqual(await s.req(path, { token: "tok-mark" }), { status: 429, body: { ok: false, error: "rate_limited" } }, path);
    assert.equal(await ask(path, "tok-dro", "203.0.113.1"), 200, path);
  }
  s.env.TRUSTED_ISSUERS += ", https://dev.clerk.accounts.dev";
  assert.equal(await ask(LISTS[0], "tok-dev", "203.0.113.1"), 200, "the same user id at another issuer is someone else");
});

test("a refused list reads no table and no profile, and other calls aren't refused with it", async () => {
  const s = setup();
  s.env.ACCOUNT_RL = { limit: async () => ({ success: false }) };
  const { whoami } = s.env.IDENTITY;
  s.env.IDENTITY.whoami = (token, options = {}) => (options.profile ? assert.fail("read the profile") : whoami(token, options));
  const { prepare } = s.env.DB;
  s.env.DB.prepare = () => assert.fail("read a table");
  for (const path of LISTS) assert.equal((await s.req(path, { token: "tok-mark" })).status, 429, path);
  const refused = await worker.fetch(new Request(`https://yoke.is${LISTS[0]}`, { headers: { authorization: "Bearer tok-mark" } }), s.env, s.ctx);
  assert.equal(refused.headers.get("retry-after"), "60");
  s.env.DB.prepare = prepare;
  assert.equal((await s.req("/api/support/me", { token: "tok-mark" })).status, 200);
});

test("the limit is set well above the app's two requests a minute, with counters of its own", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const limits = [...toml.matchAll(/\[\[ratelimits\]\]\nname = "(\w+)"\nnamespace_id = "(\d+)"\nsimple = \{ limit = (\d+), period = (\d+) \}/g)].map((m) => m.slice(1));
  const [, id, limit, period] = limits.find(([name]) => name === "ACCOUNT_RL") ?? [];
  assert.deepEqual([limit, period], ["30", "60"]);
  assert.equal(limits.filter((l) => l[1] === id).length, 1);
});

test("without that limit in its settings, a copy of the site still lists tickets", async () => {
  const s = setup();
  assert.equal(s.env.ACCOUNT_RL, undefined);
  for (const path of LISTS) assert.equal((await s.req(path, { token: "tok-mark" })).status, 200, path);
});

test("my-tickets takes its rows in order from an index, for the account and for each address, so it reads no more than it may show", async () => {
  const s = setup();
  fill(s, 3);
  fill(s, 3, { user: null, email: "mark@example.com" });
  const ran = await plans(s, "/api/support/my-tickets", "tok-mark");
  assert.equal(ran.length, 3, "the account, and Mark's two addresses");
  for (const { sql, plan } of ran) {
    assert.match(sql, /LIMIT/);
    assert.deepEqual(plan.map((p) => p.detail.replace(/ \(.*/, "")), [`SEARCH tickets USING INDEX ${/email = /.test(sql) ? "idx_tickets_address" : "idx_tickets_account"}`]);
  }
});

test("my-tickets looks up at most 20 of an account's addresses", async () => {
  const s = setup();
  const emails = Array.from({ length: 21 }, (_, i) => `mark${i}@example.com`);
  const { whoami } = s.env.IDENTITY;
  s.env.IDENTITY.whoami = async (token, options) => {
    const answer = await whoami(token, options);
    return options.profile ? { ...answer, signed: { ...answer.signed, emails, email: emails[0] } } : answer;
  };
  assert.equal((await plans(s, "/api/support/my-tickets", "tok-mark")).length, 21, "the account and 20 addresses");
});

test("my-tickets merges the account's tickets and each address's by newest change, up to its limit", async () => {
  const s = setup();
  const own = fill(s, MY_TICKETS_MAX, { from: 5 });
  const a = fill(s, 2, { user: null, email: "mark@example.com", from: 3 });
  const b = fill(s, 2, { user: null, email: "mark@work.example", from: 4 });
  const read = async () => (await s.req("/api/support/my-tickets", { token: "tok-mark" })).body;
  const { tickets, more } = await read();
  assert.deepEqual(tickets.map((t) => t.number), [...a.reverse(), ...b.reverse(), ...own.reverse()].slice(0, MY_TICKETS_MAX));
  assert.equal(more, true);
  // Changed at the same moment, the higher number is first.
  s.db.prepare("UPDATE tickets SET updated_at = ?1 WHERE user_id IS NULL").run(day(1));
  assert.deepEqual((await read()).tickets.slice(0, 4).map((t) => t.number), [...b, ...a]);
});

test("ticket-updates looks at the account's newest changes only, and says there may be more", async () => {
  assert.equal(UPDATES_LOOK, 500);
  const s = setup();
  const [old] = fill(s, 1, { role: "admin", from: 29 });
  fill(s, UPDATES_LOOK - 1);
  const read = async () => (await s.req("/api/support/ticket-updates", { token: "tok-mark" })).body;
  let u = await read();
  assert.deepEqual([u.tickets.map((t) => t.number), u.more], [[old], false]);
  const [reply] = fill(s, 1, { role: "admin", from: 1 });
  u = await read();
  assert.deepEqual([u.tickets.map((t) => t.number), u.more], [[reply], true]);
  // Tickets that haven't changed for a month can't hold a reply that is still shown.
  s.db.prepare("UPDATE tickets SET updated_at = ?1 WHERE id NOT IN (?2, ?3)").run(day(31), old, reply);
  u = await read();
  assert.deepEqual([u.tickets.map((t) => t.number), u.more], [[reply, old], false]);
});

test("ticket-updates takes the account's tickets in order from an index", async () => {
  const s = setup();
  fill(s, 3, { role: "admin" });
  const ran = await plans(s, "/api/support/ticket-updates", "tok-mark");
  assert.ok(ran.length);
  for (const { plan } of ran) {
    assert.ok(plan.some((p) => /USING (COVERING )?INDEX idx_tickets_account \(issuer=\? AND user_id=\? AND updated_at>\?\)/.test(p.detail)), JSON.stringify(plan));
  }
});
