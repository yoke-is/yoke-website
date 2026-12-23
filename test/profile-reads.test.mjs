// A signed-in account's profile comes from Clerk, through the relay. The support routes read it only for a
// request they are about to carry out, and count each account's requests first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEW_PER_DAY, SENT_PER_HOUR } from "../src/support-dm.js";
import { LIVE, setup } from "./support-env.mjs";

const MESSAGES = "/api/support/messages";
const LIMITED = { ok: false, error: "rate_limited" };

async function site() {
  const s = setup();
  s.db.exec(readFileSync(new URL("../migrations/0016_cs_messages.sql", import.meta.url), "utf8"));
  s.profiles = 0;
  const { whoami } = s.env.IDENTITY;
  s.env.IDENTITY.whoami = async (token, options) => {
    s.profiles += options.profile ? 1 : 0;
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
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: members[NEW_PER_DAY], message: "hi" })), [429, "rate_limited", 0], "a sixth new conversation");
  for (let i = NEW_PER_DAY; i < SENT_PER_HOUR; i++) assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { to: s.mark, message: "hi" })), [429, "rate_limited", 0], "to the same member");
  assert.deepEqual(await s.costs(() => s.send("tok-eve", { message: "hi" }, `${MESSAGES}/1`)), [429, "rate_limited", 0], "in a conversation");
  s.db.prepare("UPDATE cs_conversations SET created_at = '2000-01-01T00:00:00.000Z'").run();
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

test("without those limits in its settings, a copy of the site still takes messages and tickets", async () => {
  const s = await site();
  delete s.env.TICKETS_RL;
  assert.equal(s.env.POSTHOG_RL, undefined);
  assert.equal((await s.send("tok-eve", { to: s.mark, message: "hi" })).status, 200);
  assert.equal((await s.req("/api/tickets", { method: "POST", token: "tok-eve", body: { email: "a@example.com", subject: "s", message: "m" } })).status, 200);
});
