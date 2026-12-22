// Messages between anyone signed in and a member of the customer success group (src/support-dm.js).
// Real SQLite with the real migrations; the relay's Identity entrypoint is a fake that answers for a few
// fixed tokens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { maybePurge } from "../src/tickets.js";

const LIVE = "https://clerk.yoke.is";
const ADMIN = "a".repeat(48);

// What the relay says each token is. tok-dev is the same user id on a development instance.
const ACCOUNTS = {
  "tok-ada": { issuer: LIVE, user: "user_ada", emails: ["ada@example.com", "ada@work.example"], email: "ada@example.com", name: "Ada" },
  "tok-bob": { issuer: `${LIVE}/`, user: "user_bob", emails: [], email: "", name: "Bob" },
  "tok-cy": { issuer: LIVE, user: "user_cy", emails: ["cy@example.com"], email: "cy@example.com", name: "Cy\u202e Evil" },
  "tok-dev": { issuer: "https://dev.clerk.accounts.dev", user: "user_ada", emails: ["ada+clerk_test@example.com"], email: "ada+clerk_test@example.com", name: "Ada" },
};

function d1() {
  const db = new DatabaseSync(":memory:");
  // D1 enforces foreign keys, as SQLite does only when asked.
  db.exec("PRAGMA foreign_keys = ON");
  for (const m of ["0003_tickets.sql", "0004_ticket_purge.sql", "0013_tickets_ip.sql", "0014_cs_members.sql", "0015_tickets_account.sql", "0016_cs_messages.sql"]) {
    db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  }
  const exec = (sql, args) => (/RETURNING|^\s*SELECT/i.test(sql)
    ? { results: db.prepare(sql).all(...args), meta: { changes: 0 } }
    : { results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } });
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => exec(sql, args),
    run: async () => exec(sql, args),
  });
  return {
    db, prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try { const out = stmts.map((s) => exec(s.sql, s.args)); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; }
    },
  };
}

function setup({ identity = true } = {}) {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, ...JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: `mail-${sent.length}` }), { status: 200 });
  };
  const asked = [];
  const IDENTITY = {
    async whoami(token, options) {
      asked.push({ token, options });
      if (token === "tok-down") return { ok: false, error: "unavailable" };
      if (token === "tok-throws") throw new Error("binding failed");
      const a = ACCOUNTS[token];
      if (!a) return { ok: false, error: "signed_out" };
      const { emails, email, name, ...base } = a;
      return { ok: true, signed: options?.profile ? a : base };
    },
  };
  const env = {
    DB: d1(), IP_SALT: "salt", RESEND_API_KEY: "re_test", ADMIN_TOKEN: ADMIN, SUPPORT_NOTIFY: "ops@example.com",
    TRUSTED_ISSUERS: LIVE, TICKETS_RL: { limit: async () => ({ success: true }) },
    ...(identity && { IDENTITY }),
  };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const req = async (path, { method = "GET", body, token, headers = {} } = {}) => {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`, {
      method,
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...(token && { authorization: `Bearer ${token}` }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), env, ctx);
    await Promise.all(pending.splice(0));
    return { status: res.status, body: await res.json() };
  };
  const admin = (path, opts = {}) => req(path, { ...opts, token: ADMIN });
  return { env, sent, asked, req, admin };
}


const addMember = async (admin, user, name) =>
  (await admin("/api/admin/cs-members", { method: "POST", body: { issuer: LIVE, user, name } })).body.handle;

test("someone who shares no project writes to a member, it reaches the member, and the reply comes back", async () => {
  const { req, admin } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  const sent = await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "  Hey Ada, I wanted to share this with you  " } });
  assert.deepEqual(sent, { status: 200, body: { ok: true, conversation: 1, message: 1 } });

  const inbox = await req("/api/support/messages", { token: "tok-ada" });
  assert.equal(inbox.status, 200);
  assert.equal(inbox.body.member, ada);
  assert.equal(inbox.body.conversations.length, 1);
  const [c] = inbox.body.conversations;
  assert.deepEqual({ ...c, messages: c.messages.map(({ created_at, ...m }) => m) }, {
    id: 1, as: "member", with: { name: "Bob" }, blocked: false,
    messages: [{ id: 1, from: "them", body: "Hey Ada, I wanted to share this with you" }],
  });
  assert.equal(inbox.body.last, 1);
  assert.equal(inbox.body.next, null);

  assert.deepEqual(await req("/api/support/messages/1", { method: "POST", token: "tok-ada", body: { message: "Thanks, Bob!" } }),
    { status: 200, body: { ok: true, conversation: 1, message: 2 } });
  const back = await req("/api/support/messages?after=1", { token: "tok-bob" });
  assert.equal(back.body.member, null);
  assert.deepEqual(back.body.conversations.map((x) => ({ ...x, messages: x.messages.map(({ created_at, ...m }) => m) })), [{
    id: 1, as: "user", with: { handle: ada, name: "Ada" },
    messages: [{ id: 2, from: "them", body: "Thanks, Bob!" }],
  }]);
  // Writing to the same member again carries on the same conversation.
  assert.deepEqual(await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "One more thing" } }),
    { status: 200, body: { ok: true, conversation: 1, message: 3 } });
});

test("a conversation is readable and answerable only by its two people", async () => {
  const { req, admin } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  const bob = await addMember(admin, "user_bob", "Bob");
  await req("/api/support/messages", { method: "POST", token: "tok-cy", body: { to: ada, message: "private to Ada" } });
  // Another member of the group is not in it: they see nothing and can't answer it.
  const other = await req("/api/support/messages", { token: "tok-bob" });
  assert.equal(other.body.member, bob);
  assert.deepEqual(other.body.conversations, []);
  assert.deepEqual(await req("/api/support/messages/1", { method: "POST", token: "tok-bob", body: { message: "hi" } }), { status: 404, body: { ok: false, error: "not_found" } });
  assert.deepEqual(await req("/api/support/messages/1/block", { method: "POST", token: "tok-bob" }), { status: 404, body: { ok: false, error: "not_found" } });
  // The member sees the writer's name cleaned of control characters, and never their account id or address.
  const inbox = await req("/api/support/messages", { token: "tok-ada" });
  assert.deepEqual(inbox.body.conversations[0].with, { name: "Cy Evil" });
  assert.doesNotMatch(JSON.stringify(inbox.body), /user_cy|cy@example|clerk/);
  const mine = await req("/api/support/messages", { token: "tok-cy" });
  assert.doesNotMatch(JSON.stringify(mine.body), /user_ada|clerk/);
});

test("what can't be sent is refused, and nothing is stored for it", async () => {
  const { req, admin, env } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  const post = (token, body) => req("/api/support/messages", { method: "POST", token, body });
  assert.deepEqual(await post(undefined, { to: ada, message: "hi" }), { status: 401, body: { ok: false, error: "sign_in_required" } });
  assert.deepEqual(await post("tok-dev", { to: ada, message: "hi" }), { status: 401, body: { ok: false, error: "sign_in_required" } });
  assert.deepEqual(await post("tok-bob", { to: "cs_0000000000000000", message: "hi" }), { status: 404, body: { ok: false, error: "no_member" } });
  assert.deepEqual(await post("tok-bob", { to: "user_ada", message: "hi" }), { status: 404, body: { ok: false, error: "no_member" } });
  assert.deepEqual(await post("tok-ada", { to: ada, message: "hi" }), { status: 400, body: { ok: false, error: "self" } });
  assert.deepEqual(await post("tok-bob", { to: ada, message: "   " }), { status: 400, body: { ok: false, error: "message_required" } });
  assert.deepEqual(await post("tok-bob", { to: ada, message: "x".repeat(4001) }), { status: 413, body: { ok: false, error: "message_too_long" } });
  assert.equal((await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "hi" }, headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await req("/api/support/messages", { method: "PUT", token: "tok-bob" })).status, 405);
  assert.equal((await req("/api/support/messages/9", { method: "POST", token: "tok-bob", body: { message: "hi" } })).status, 404);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_messages").get().n, 0);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_conversations").get().n, 0);
  // A message of exactly the limit goes.
  assert.equal((await post("tok-bob", { to: ada, message: "x".repeat(4000) })).status, 200);
});

test("a member blocks someone, whose messages to them are then refused until unblocked", async () => {
  const { req, admin, env } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "hi" } });
  // The writer can't block the member.
  assert.deepEqual(await req("/api/support/messages/1/block", { method: "POST", token: "tok-bob" }), { status: 403, body: { ok: false, error: "members_only" } });
  assert.deepEqual(await req("/api/support/messages/1/block", { method: "POST", token: "tok-ada" }), { status: 200, body: { ok: true, blocked: true } });
  assert.equal((await req("/api/support/messages", { token: "tok-ada" })).body.conversations[0].blocked, true);
  assert.deepEqual(await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "again" } }), { status: 403, body: { ok: false, error: "blocked" } });
  assert.deepEqual(await req("/api/support/messages/1", { method: "POST", token: "tok-bob", body: { message: "again" } }), { status: 403, body: { ok: false, error: "blocked" } });
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_messages").get().n, 1);
  // The member can still answer, and unblock.
  assert.equal((await req("/api/support/messages/1", { method: "POST", token: "tok-ada", body: { message: "ok" } })).status, 200);
  assert.deepEqual(await req("/api/support/messages/1/block", { method: "DELETE", token: "tok-ada" }), { status: 200, body: { ok: true, blocked: false } });
  assert.equal((await req("/api/support/messages/1", { method: "POST", token: "tok-bob", body: { message: "thanks" } })).status, 200);
});

test("each account starts 5 conversations a day and sends 30 messages an hour", async () => {
  const { req, admin, env } = setup();
  const handles = [];
  for (let i = 0; i < 6; i++) handles.push(await addMember(admin, `user_m${i}`, `M${i}`));
  for (let i = 0; i < 5; i++) assert.equal((await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: handles[i], message: "hi" } })).status, 200);
  assert.deepEqual(await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: handles[5], message: "hi" } }),
    { status: 429, body: { ok: false, error: "rate_limited" } });
  // Someone else isn't held by Bob's count.
  assert.equal((await req("/api/support/messages", { method: "POST", token: "tok-cy", body: { to: handles[5], message: "hi" } })).status, 200);
  for (let i = 0; i < 25; i++) assert.equal((await req("/api/support/messages/1", { method: "POST", token: "tok-bob", body: { message: `m${i}` } })).status, 200, `message ${i}`);
  assert.deepEqual(await req("/api/support/messages/1", { method: "POST", token: "tok-bob", body: { message: "one too many" } }),
    { status: 429, body: { ok: false, error: "rate_limited" } });
  const n = env.DB.db.prepare("SELECT count(*) AS n FROM cs_messages m JOIN cs_conversations c ON c.id = m.conversation WHERE c.user_id = 'user_bob'").get().n;
  assert.equal(n, 30);
  // An hour on, the count starts again.
  env.DB.db.prepare("UPDATE cs_messages SET created_at = '2000-01-01T00:00:00.000Z'").run();
  assert.equal((await req("/api/support/messages/1", { method: "POST", token: "tok-bob", body: { message: "later" } })).status, 200);
});

test("a conversation with no message for a year goes with the daily purge", async () => {
  const { req, admin, env } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "old" } });
  await req("/api/support/messages", { method: "POST", token: "tok-cy", body: { to: ada, message: "new" } });
  const now = Date.parse("2030-06-01T00:00:00Z");
  env.DB.db.prepare("UPDATE cs_conversations SET updated_at = ?1 WHERE id = 1").run(new Date(now - 366 * 86400e3).toISOString());
  env.DB.db.prepare("UPDATE cs_conversations SET updated_at = ?1 WHERE id = 2").run(new Date(now - 364 * 86400e3).toISOString());
  const result = await maybePurge(env, now);
  assert.deepEqual(result.messages, { conversations: 1 });
  assert.deepEqual(env.DB.db.prepare("SELECT conversation, body FROM cs_messages").all().map((r) => ({ ...r })), [{ conversation: 2, body: "new" }]);
});

test("a first message the hourly cap refuses leaves no conversation behind to count against the day", async () => {
  const { req, admin, env } = setup();
  const handles = [];
  for (let i = 0; i < 3; i++) handles.push(await addMember(admin, `user_m${i}`, `M${i}`));
  for (let i = 0; i < 30; i++) assert.equal((await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: handles[0], message: `m${i}` } })).status, 200);
  assert.deepEqual(await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: handles[1], message: "hi" } }),
    { status: 429, body: { ok: false, error: "rate_limited" } });
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_conversations WHERE member = ?1").get(handles[1]).n, 0);
  // An hour on, that member's first message starts the conversation with it.
  env.DB.db.prepare("UPDATE cs_messages SET created_at = '2000-01-01T00:00:00.000Z'").run();
  const sent = await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: handles[1], message: "hi again" } });
  assert.equal(sent.status, 200);
  assert.deepEqual(env.DB.db.prepare("SELECT body FROM cs_messages WHERE conversation = ?1").all(sent.body.conversation).map((r) => r.body), ["hi again"]);
});

test("removing a member deletes the conversations with them and their blocks; a block outlives the purge", async () => {
  const { req, admin, env } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "hi" } });
  await req("/api/support/messages/1/block", { method: "POST", token: "tok-ada" });
  const now = Date.parse("2030-06-01T00:00:00Z");
  env.DB.db.prepare("UPDATE cs_conversations SET updated_at = '2000-01-01T00:00:00.000Z'").run();
  await maybePurge(env, now);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_conversations").get().n, 0);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_blocks").get().n, 1);
  assert.deepEqual(await req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message: "again" } }), { status: 403, body: { ok: false, error: "blocked" } });
  await req("/api/support/messages", { method: "POST", token: "tok-cy", body: { to: ada, message: "from Cy" } });
  assert.equal((await admin(`/api/admin/cs-members/${ada}`, { method: "DELETE" })).status, 200);
  for (const t of ["cs_conversations", "cs_messages", "cs_blocks"]) assert.equal(env.DB.db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n, 0, t);
});

test("ids are never used again, so a poll from an old cursor still finds what came after", async () => {
  const { req, env, admin } = setup();
  const ada = await addMember(admin, "user_ada", "Ada");
  const say = (message) => req("/api/support/messages", { method: "POST", token: "tok-bob", body: { to: ada, message } });
  const first = await say("one");
  const { last } = (await req("/api/support/messages", { token: "tok-bob" })).body;
  env.DB.db.exec("DELETE FROM cs_conversations"); // as the purge does, and removing the member by cascade
  const again = await say("two");
  assert.equal(again.status, 200);
  assert.notEqual(again.body.conversation, first.body.conversation, "a saved conversation id never names another one");
  const seen = await req(`/api/support/messages?after=${last}`, { token: "tok-bob" });
  assert.deepEqual(seen.body.conversations.flatMap((c) => c.messages.map((m) => m.body)), ["two"]);
});
