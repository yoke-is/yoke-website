// What messages to the customer success group may take in the site's database (src/support-dm.js STORE,
// migrations/0023_message_storage.sql): one account's, and everyone's together.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEW_PER_DAY, SENT_PER_HOUR, STORE } from "../src/support-dm.js";
import { maybePurge } from "../src/tickets.js";
import { LIVE, setup } from "./support-env.mjs";

const MESSAGES = "/api/support/messages";
const OLD = "2026-01-01T00:00:00.000Z";
const migrate = (s, m) => s.db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));

async function site() {
  const s = setup();
  s.db.exec("PRAGMA foreign_keys = ON"); // as D1 has it
  migrate(s, "0016_cs_messages.sql");
  migrate(s, "0023_message_storage.sql");
  s.mark = await s.addMember("user_mark", "Mark");
  s.send = async (token, body, path = MESSAGES) => {
    const r = await s.req(path, { method: "POST", token, body });
    return [r.status, r.body.error ?? "ok"];
  };
  s.stored = () => s.db.prepare("SELECT bytes FROM message_storage").get().bytes;
  s.count = (table) => s.db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  // `n` older messages in a conversation, so the hour's limit isn't the one met.
  s.fill = (n, body, { conversation = 1, role = "user" } = {}) => {
    const add = s.db.prepare("INSERT INTO cs_messages (conversation, role, body, created_at) VALUES (?, ?, ?, ?)");
    for (let i = 0; i < n; i++) add.run(conversation, role, body, OLD);
  };
  return s;
}

const real = (s) => s.db.prepare("SELECT count(*) * 1024 + coalesce(sum(length(CAST(body AS BLOB))), 0) AS n FROM cs_messages").get().n;

test("the stored total follows every message, purge and removed member", async () => {
  const s = await site();
  assert.equal(s.stored(), 0);
  await s.send("tok-eve", { to: s.mark, message: "日本語" });
  assert.equal(s.stored(), 1024 + 9, "in bytes, not characters");
  await s.send("tok-mark", { message: "answer" }, `${MESSAGES}/1`);
  await s.send("tok-dro", { to: s.mark, message: "hi" });
  assert.equal(s.stored(), real(s));
  assert.equal(s.stored(), 3 * 1024 + 9 + 6 + 2);
  s.db.prepare("UPDATE cs_conversations SET updated_at = ? WHERE id = 1").run("2000-01-01T00:00:00.000Z");
  assert.deepEqual((await maybePurge(s.env)).messages, { conversations: 1 });
  assert.equal(s.stored(), 1024 + 2);
  await s.req(`/api/admin/cs-members/${s.mark}`, { method: "DELETE", token: s.env.ADMIN_TOKEN });
  assert.deepEqual([s.count("cs_messages"), s.stored()], [0, 0]);
});

test("the migration counts what was stored before it, and running it again changes nothing", async () => {
  const s = setup();
  migrate(s, "0016_cs_messages.sql");
  const handle = await s.addMember("user_mark", "Mark");
  s.db.prepare("INSERT INTO cs_conversations (issuer, user_id, member, name, created_at, updated_at) VALUES (?, 'user_eve', ?, 'Eve', ?, ?)").run(LIVE, handle, OLD, OLD);
  s.db.prepare("INSERT INTO cs_messages (conversation, role, body, created_at) VALUES (1, 'user', 'héllo', ?)").run(OLD);
  for (let i = 0; i < 2; i++) {
    migrate(s, "0023_message_storage.sql");
    assert.equal(s.db.prepare("SELECT bytes FROM message_storage").get().bytes, 1024 + 6);
  }
});

test("once everyone's messages fill the storage, people's are refused and members can still answer", async () => {
  const s = await site();
  assert.deepEqual(await s.send("tok-eve", { to: s.mark, message: "hi" }), [200, "ok"]);
  s.db.prepare("UPDATE message_storage SET bytes = ?").run(STORE.all);
  for (const [token, body, path] of [["tok-eve", { to: s.mark, message: "x" }], ["tok-eve", { message: "x" }, `${MESSAGES}/1`], ["tok-dro", { to: s.mark, message: "x" }]]) {
    assert.deepEqual(await s.send(token, body, path), [503, "messages_full"]);
  }
  assert.deepEqual([s.count("cs_messages"), s.count("cs_conversations")], [1, 1]);
  assert.deepEqual(await s.send("tok-mark", { message: "answer" }, `${MESSAGES}/1`), [200, "ok"]);
  s.db.prepare("UPDATE message_storage SET bytes = ?").run(STORE.all - 1);
  assert.deepEqual(await s.send("tok-dro", { to: s.mark, message: "x" }), [200, "ok"], "the last one that fits");
  assert.deepEqual(await s.send("tok-dro", { to: s.mark, message: "x" }), [503, "messages_full"]);
});

test("one account's messages stop at its own limit, over all its conversations, and nobody else's do", async () => {
  assert.deepEqual(STORE, { account: 1024 * 1024, all: 50 * 1024 * 1024 });
  const s = await site();
  const dro = await s.addMember("user_dro", "Dro");
  await s.send("tok-eve", { to: s.mark, message: "hi" });
  await s.send("tok-eve", { to: dro, message: "hi" });
  const size = 1024 + 12000;
  s.fill(200, "answer", { role: "member" });
  s.fill(Math.floor((STORE.account - 2 * 1026) / size), "語".repeat(4000));
  assert.deepEqual(await s.send("tok-eve", { message: "x" }, `${MESSAGES}/2`), [200, "ok"], "members' answers don't count");
  s.fill(1, "語".repeat(4000), { conversation: 2 });
  const before = s.count("cs_messages");
  for (const [body, path] of [[{ to: s.mark, message: "x" }], [{ message: "x" }, `${MESSAGES}/2`]]) assert.deepEqual(await s.send("tok-eve", body, path), [409, "account_messages_full"]);
  const another = await s.addMember("user_other", "Other");
  assert.deepEqual(await s.send("tok-eve", { to: another, message: "x" }), [409, "account_messages_full"], "nor a new conversation");
  assert.deepEqual([s.count("cs_messages"), s.count("cs_conversations")], [before, 2]);
  assert.deepEqual(await s.send("tok-mark", { message: "answer" }, `${MESSAGES}/1`), [200, "ok"]);
  assert.deepEqual(await s.send("tok-dro", { to: s.mark, message: "hi" }), [200, "ok"], "another account");
});

test("messages sent at once can't pass a limit together", async () => {
  const s = await site();
  await s.send("tok-eve", { to: s.mark, message: "hi" });
  const dro = await s.addMember("user_dro", "Dro");
  const { whoami } = s.env.IDENTITY;
  // Another message lands between the first look at the limits and the write.
  let meanwhile = () => {};
  s.env.IDENTITY.whoami = (token, options) => (options.profile && meanwhile(), whoami(token, options));
  const ways = [[{ to: s.mark, message: "x" }], [{ message: "x" }, `${MESSAGES}/1`], [{ to: dro, message: "x" }]];
  meanwhile = () => s.db.prepare("UPDATE message_storage SET bytes = ?").run(STORE.all);
  for (const [body, path] of ways) {
    s.db.prepare("UPDATE message_storage SET bytes = 0").run();
    assert.deepEqual(await s.send("tok-eve", body, path), [503, "messages_full"]);
  }
  s.db.prepare("UPDATE message_storage SET bytes = 0").run();
  for (const [body, path] of ways) {
    s.db.prepare("DELETE FROM cs_messages WHERE created_at = ?").run(OLD);
    meanwhile = () => s.fill(Math.ceil(STORE.account / 5024), "x".repeat(4000));
    assert.deepEqual(await s.send("tok-eve", body, path), [409, "account_messages_full"]);
  }
  assert.equal(s.count("cs_conversations"), 1);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM cs_messages WHERE created_at <> ?").get(OLD).n, 1);
  // The hour's limit and the day's, the same way.
  s.db.prepare("DELETE FROM cs_messages WHERE created_at = ?").run(OLD);
  const now = new Date().toISOString();
  meanwhile = () => { for (let i = s.count("cs_messages"); i < SENT_PER_HOUR; i++) s.db.prepare("INSERT INTO cs_messages (conversation, role, body, created_at) VALUES (1, 'user', 'x', ?)").run(now); };
  for (const [body, path] of ways) {
    s.db.prepare("DELETE FROM cs_messages WHERE id > 1").run();
    assert.deepEqual(await s.send("tok-eve", body, path), [429, "rate_limited"]);
    assert.equal(s.count("cs_messages"), SENT_PER_HOUR);
  }
  s.db.prepare("DELETE FROM cs_messages WHERE id > 1").run();
  const members = [];
  for (let i = 1; i < NEW_PER_DAY; i++) members.push(await s.addMember(`user_m${i}`, `M${i}`));
  meanwhile = () => { for (const m of members) s.db.prepare("INSERT OR IGNORE INTO cs_conversations (issuer, user_id, member, name, created_at, updated_at) VALUES (?, 'user_eve', ?, 'Eve', ?, ?)").run(LIVE, m, now, now); };
  assert.deepEqual(await s.send("tok-eve", { to: dro, message: "x" }), [429, "rate_limited"]);
  assert.deepEqual([s.count("cs_conversations"), s.count("cs_messages")], [NEW_PER_DAY, 1]);
});
