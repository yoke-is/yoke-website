// A signed-in account's profile comes from Clerk, through the relay. The support queue reads it only for a
// member, sending a message only when the message can be sent, and signed-in tickets and sending are counted
// for the account first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEW_PER_DAY, SENT_PER_HOUR } from "../src/support-dm.js";
import worker from "../src/worker.js";
import { LIVE, setup } from "./support-env.mjs";

const MESSAGES = "/api/support/messages";
const LIMITED = { ok: false, error: "rate_limited" };

async function site() {
  const s = setup();
  s.db.exec("PRAGMA foreign_keys = ON"); // as D1 has it
  for (const m of ["0016_cs_messages.sql", "0023_message_storage.sql"]) s.db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  s.profiles = 0;
  const { whoami } = s.env.IDENTITY;
  s.env.IDENTITY.whoami = async (token, options) => {
    s.profiles += options.profile ? 1 : 0;
    if (options.profile) await s.meanwhile?.();
    if (options.profile && token === s.banned) return { ok: false, error: "signed_out" };
    const answer = await whoami(token, options);
    return options.profile && answer.ok ? { ...answer, signed: { ...answer.signed, name: `Name of ${token}` } } : answer;
  };
  s.mark = await s.addMember("user_mark", "Mark");
  s.send = (token, body, path = MESSAGES) => s.req(path, { method: "POST", token, body });
  // The answer, and how many profiles it took.
  s.costs = async (ask) => {
    const before = s.profiles;
    const r = await ask();
    return [r.status, r.body.error ?? "ok", s.profiles - before];
  };
  return s;
}

// Refuses an account's requests past `most`, on the limiter `name`, and keeps every key it was asked about.
function limiter(s, name, most) {
  const seen = new Map();
  s.env[name] = { limit: async ({ key }) => (seen.set(key, (seen.get(key) ?? 0) + 1), { success: !key.includes("user_") || seen.get(key) <= most }) };
  return seen;
}

test("the queue reads a profile only for a member, and a banned member is still refused", async () => {
  const s = await site();
  const id = await s.ticket("Broken");
  for (const path of ["/queue", `/tickets/${id}`, "/tickets/junk"]) {
    assert.deepEqual(await s.costs(() => s.req(`/api/support${path}`, { token: "tok-eve" })), [403, "not_a_member", 0], path);
  }
  assert.deepEqual(await s.costs(() => s.req("/api/support/queue", { token: "tok-mark" })), [200, "ok", 1]);
  await s.addMember("user_ban", "Ban");
  assert.deepEqual(await s.costs(() => s.req("/api/support/queue", { token: "tok-ban" })), [401, "sign_in_required", 1]);
});

test("a message that can't be sent reads no profile, and one that is sent reads it once", async () => {
  const s = await site();
  const eve = (body, path) => s.costs(() => s.send("tok-eve", body, path));
  assert.deepEqual(await eve({}), [400, "message_required", 0]);
  assert.deepEqual(await eve({ to: "cs_0000000000000000", message: "hi" }), [404, "no_member", 0]);
  assert.deepEqual(await eve({ message: "hi" }, `${MESSAGES}/1`), [404, "not_found", 0]);
  assert.deepEqual(await s.costs(() => s.send("tok-mark", { to: s.mark, message: "hi" })), [400, "self", 0]);
  assert.deepEqual(await eve({ to: s.mark, message: "hi" }), [200, "ok", 1]);
  assert.deepEqual(await eve({ to: s.mark, message: "again" }), [200, "ok", 1]);
  assert.deepEqual(await eve({ message: "and again" }, `${MESSAGES}/1`), [200, "ok", 1]);
  assert.deepEqual(await eve({ message: " " }, `${MESSAGES}/1`), [400, "message_required", 0]);
  assert.deepEqual(await s.costs(() => s.send("tok-mark", { message: "answer" }, `${MESSAGES}/1`)), [200, "ok", 1]);
  assert.equal((await s.req(`${MESSAGES}/1/block`, { method: "POST", token: "tok-mark" })).status, 200);
  assert.deepEqual(await eve({ to: s.mark, message: "hi" }), [403, "blocked", 0]);
  assert.deepEqual(await eve({ message: "hi" }, `${MESSAGES}/1`), [403, "blocked", 0]);
});

test("a message past the hour's or the day's limit reads no profile", async () => {
  const s = await site();
  const members = [s.mark];
  for (let i = 0; i < NEW_PER_DAY; i++) members.push(await s.addMember(`user_m${i}`, `M${i}`));
  for (const to of members.slice(0, NEW_PER_DAY)) assert.equal((await s.send("tok-eve", { to, message: "hi" })).status, 200);
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: members[NEW_PER_DAY], message: "hi" })), [429, "rate_limited", 0], "a new conversation past the day's");
  s.db.prepare("UPDATE cs_conversations SET created_at = ?").run(new Date(Date.now() - 23 * 3600e3).toISOString());
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: members[NEW_PER_DAY], message: "hi" })), [429, "rate_limited", 0], "23 hours on");
  for (let i = NEW_PER_DAY; i < SENT_PER_HOUR; i++) assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: s.mark, message: "hi" })), [429, "rate_limited", 0], "to the same member");
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { message: "hi" }, `${MESSAGES}/1`)), [429, "rate_limited", 0], "in a conversation");
  s.db.prepare("UPDATE cs_conversations SET created_at = ?").run(new Date(Date.now() - 25 * 3600e3).toISOString());
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: members[NEW_PER_DAY], message: "hi" })), [429, "rate_limited", 0], "a new one, by the hour's limit");
});

test("a banned account's message is refused and nothing of it is kept", async () => {
  const s = await site();
  assert.deepEqual(await s.costs(() => s.send("tok-ban", { to: s.mark, message: "hi" })), [401, "sign_in_required", 1]);
  assert.equal(s.db.prepare("SELECT (SELECT count(*) FROM cs_messages) + (SELECT count(*) FROM cs_conversations) AS n").get().n, 0);
});

test("whoever is banned after a conversation began can't go on with it", async () => {
  const s = await site();
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  for (const token of ["tok-eve", "tok-mark"]) {
    s.banned = token;
    assert.deepEqual(await s.costs(() => s.send(token, { message: "more" }, `${MESSAGES}/1`)), [401, "sign_in_required", 1], token);
  }
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM cs_messages").get().n, 1);
});

test("each message keeps the writer's name up to date, and a member's answers don't use up the writer's hour", async () => {
  const s = await site();
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  const named = () => s.db.prepare("SELECT name FROM cs_conversations").get().name;
  assert.equal(named(), "Name of tok-eve");
  s.db.prepare("UPDATE cs_conversations SET name = 'Old name'").run();
  assert.equal((await s.send("tok-mark", { message: "answer" }, `${MESSAGES}/1`)).status, 200);
  assert.equal(named(), "Old name");
  for (let i = 1; i < SENT_PER_HOUR; i++) assert.equal((await s.send("tok-eve", { message: "hi" }, `${MESSAGES}/1`)).status, 200, `message ${i + 1}`);
  assert.equal(named(), "Name of tok-eve");
  assert.equal((await s.send("tok-eve", { message: "hi" }, `${MESSAGES}/1`)).status, 429);
  s.db.prepare("UPDATE cs_messages SET created_at = '2026-01-01'").run();
  s.db.prepare("UPDATE cs_conversations SET name = 'Old name'").run();
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.equal(named(), "Name of tok-eve");
});

test("sending messages counts together for one account, before any table or profile is read", async () => {
  const s = await site();
  const seen = limiter(s, "POSTHOG_RL", 2);
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.equal((await s.send("tok-eve", { message: "hi" }, `${MESSAGES}/1`)).status, 200);
  const { prepare } = s.env.DB;
  s.env.DB.prepare = () => assert.fail("read a table");
  for (const path of [MESSAGES, `${MESSAGES}/1`]) assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: s.mark, message: "hi" }, path)), [429, "rate_limited", 0], path);
  s.env.DB.prepare = prepare;
  assert.equal((await s.send("tok-dro", { to: s.mark, message: "hi" })).status, 200, "another account");
  assert.equal((await s.req(MESSAGES, { token: "tok-eve" })).status, 200, "reading isn't counted");
  assert.deepEqual([...seen.keys()], [`messages:${LIVE} user_eve`, `messages:${LIVE} user_dro`]);
});

test("tickets made signed in count for the account too, from any address, before its profile is read", async () => {
  const s = await site();
  const seen = limiter(s, "TICKETS_RL", 2);
  const make = (token, n) => s.req("/api/tickets", { method: "POST", token, headers: { "cf-connecting-ip": `203.0.113.${n}` }, body: { email: "a@example.com", subject: "s", message: "m" } });
  assert.deepEqual([(await make("tok-eve", 1)).status, (await make("tok-eve", 2)).status], [200, 200]);
  assert.deepEqual(await s.costs(() => make("tok-eve", 3)), [429, "rate_limited", 0]);
  assert.deepEqual((await make("tok-eve", 4)).body, LIMITED);
  assert.deepEqual(await s.costs(() => make("tok-dro", 1)), [200, "ok", 1], "another account");
  assert.equal((await make(undefined, 3)).status, 200, "signed out, only the address counts");
  assert.deepEqual([...seen.keys()].filter((k) => k.includes("user_")), [`account:${LIVE} user_eve`, `account:${LIVE} user_dro`]);
});

test("what changes while the profile is read still counts: a removed member, a block, and the limits", async () => {
  const s = await site();
  const dro = await s.addMember("user_dro", "Dro");
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  const ways = [[{ to: s.mark, message: "x" }], [{ message: "x" }, `${MESSAGES}/1`], [{ to: dro, message: "x" }]];
  const now = new Date().toISOString();
  const run = (sql, ...args) => s.db.prepare(sql).run(...args);
  const kept = () => s.db.prepare("SELECT (SELECT count(*) FROM cs_conversations) AS conversations, (SELECT count(*) FROM cs_messages WHERE body = 'x') AS messages").get();
  // Blocked by both.
  s.meanwhile = () => { for (const m of [s.mark, dro]) run("INSERT OR IGNORE INTO cs_blocks (member, issuer, user_id, created_at) VALUES (?, ?, 'user_eve', ?)", m, LIVE, now); };
  for (const way of ways) {
    run("DELETE FROM cs_blocks");
    const r = await s.send("tok-eve", ...way);
    assert.deepEqual([r.status, r.body.error], [403, "blocked"]);
  }
  run("DELETE FROM cs_blocks");
  // Other messages took the last of the hour.
  s.meanwhile = () => { for (let i = s.db.prepare("SELECT count(*) AS n FROM cs_messages").get().n; i < SENT_PER_HOUR; i++) run("INSERT INTO cs_messages (conversation, role, body, created_at) VALUES (1, 'user', 'other', ?)", now); };
  for (const way of ways) {
    run("DELETE FROM cs_messages WHERE id > 1");
    const r = await s.send("tok-eve", ...way);
    assert.deepEqual([r.status, r.body.error], [429, "rate_limited"]);
  }
  run("DELETE FROM cs_messages WHERE id > 1");
  assert.deepEqual({ ...kept() }, { conversations: 1, messages: 0 });
  // Other conversations took the last of the day.
  const members = [];
  for (let i = 1; i < NEW_PER_DAY; i++) members.push(await s.addMember(`user_m${i}`, `M${i}`));
  s.meanwhile = () => { for (const m of members) run("INSERT OR IGNORE INTO cs_conversations (issuer, user_id, member, name, created_at, updated_at) VALUES (?, 'user_eve', ?, 'Eve', ?, ?)", LIVE, m, now, now); };
  assert.equal((await s.send("tok-eve", { to: dro, message: "x" })).status, 429);
  run("DELETE FROM cs_conversations WHERE id > 1");
  // The member was removed, and their conversations with them.
  const undo = s.db.prepare("SELECT * FROM cs_members WHERE handle IN (?, ?)").all(s.mark, dro);
  const put = () => { for (const m of undo) run("INSERT OR IGNORE INTO cs_members (handle, issuer, user_id, name, added_at) VALUES (?, ?, ?, ?, ?)", m.handle, m.issuer, m.user_id, m.name, m.added_at); };
  const conversation = () => run("INSERT OR IGNORE INTO cs_conversations (id, issuer, user_id, member, name, created_at, updated_at) VALUES (1, ?, 'user_eve', ?, 'Eve', '2026-01-01', '2026-01-01')", LIVE, s.mark);
  for (const [token, body, path, error] of [["tok-eve", ways[0][0], undefined, "no_member"], ["tok-eve", ways[1][0], ways[1][1], "not_found"], ["tok-eve", ways[2][0], undefined, "no_member"], ["tok-mark", { message: "x" }, `${MESSAGES}/1`, "not_found"]]) {
    put();
    conversation();
    s.meanwhile = () => run("DELETE FROM cs_members WHERE handle IN (?, ?)", s.mark, dro);
    const r = await s.send(token, body, path);
    assert.deepEqual([r.status, r.body.error], [404, error]);
  }
  put();
  assert.deepEqual(await s.costs(() => s.req("/api/support/queue", { token: "tok-mark" })), [403, "not_a_member", 1]);
  assert.equal(kept().messages, 0);
});

test("only a block by this member, of this account, stops a message", async () => {
  const s = await site();
  const dro = await s.addMember("user_dro", "Dro");
  const block = (member, issuer, user) => s.db.prepare("INSERT INTO cs_blocks (member, issuer, user_id, created_at) VALUES (?, ?, ?, '2026-01-01')").run(member, issuer, user);
  block(dro, LIVE, "user_eve");
  block(s.mark, LIVE, "user_other");
  block(s.mark, "https://elsewhere.example", "user_eve");
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200, "a first message");
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200, "another");
  assert.equal((await s.send("tok-eve", { message: "hi" }, `${MESSAGES}/1`)).status, 200, "in the conversation");
});

test("a member the writer has blocked can't answer, and no profile is read unless the block came meanwhile", async () => {
  const s = await site();
  const eve = await s.addMember("user_eve", "Eve");
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  const block = () => s.db.prepare("INSERT OR IGNORE INTO cs_blocks (member, issuer, user_id, created_at) VALUES (?, ?, 'user_mark', '2026-01-01')").run(eve, LIVE);
  const answer = () => s.costs(() => s.send("tok-mark", { message: "answer" }, `${MESSAGES}/1`));
  s.meanwhile = block;
  assert.deepEqual(await answer(), [403, "blocked", 1]);
  assert.deepEqual(await answer(), [403, "blocked", 0]);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM cs_messages").get().n, 1);
});

test("a refused message says when to try again", async () => {
  const s = await site();
  const dro = await s.addMember("user_dro", "Dro");
  const wait = async (body, path = MESSAGES) => {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer tok-eve" }, body: JSON.stringify(body) }), s.env, s.ctx);
    return [res.status, res.headers.get("retry-after")];
  };
  for (let i = 0; i < SENT_PER_HOUR; i++) assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.deepEqual(await wait({ to: s.mark, message: "hi" }), [429, "600"]);
  assert.deepEqual(await wait({ message: "hi" }, `${MESSAGES}/1`), [429, "600"]);
  assert.deepEqual(await wait({ to: dro, message: "hi" }), [429, "3600"]);
  limiter(s, "POSTHOG_RL", 0);
  assert.deepEqual(await wait({ to: s.mark, message: "hi" }), [429, "60"]);
});

test("without those limits in its settings, a copy of the site still takes messages and tickets", async () => {
  const s = await site();
  delete s.env.TICKETS_RL;
  assert.equal(s.env.POSTHOG_RL, undefined);
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.equal((await s.req("/api/tickets", { method: "POST", token: "tok-eve", body: { email: "a@example.com", subject: "s", message: "m" } })).status, 200);
});
