// GET /api/support/ticket-updates: what the app's Inbox shows a customer success member and a ticket's maker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./support-env.mjs";

const make = async (s, subject, token) =>
  (await s.req("/api/tickets", { method: "POST", token, body: { email: "typed@example.com", subject, message: `About ${subject}` } })).body;
const updates = async (s, token) => (await s.req("/api/support/ticket-updates", { token })).body;
const brief = (u) => u.tickets.map((t) => [t.number, t.kind, t.body]);
const say = async (s, ticket, message) =>
  assert.equal((await s.req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": ticket.url.split("#")[1] }, body: { message } })).status, 200);
const answer = (s, ticket, message, token) => s.req(`/api/support/tickets/${ticket.number}/messages`, { method: "POST", token, body: { message } });

test("every member gets a new ticket once, whoever made it, with a link to it in the queue and no secret", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  await s.addMember("user_dro", "Dro");
  const a = await make(s, "Signed out");
  const b = await make(s, "From a member", "tok-dro");
  for (const token of ["tok-mark", "tok-dro"]) {
    const u = await updates(s, token);
    assert.equal(u.member, true);
    assert.deepEqual(brief(u), [[b.number, "new", "About From a member"], [a.number, "new", "About Signed out"]]);
    assert.equal(u.tickets[1].url, `https://yoke.is/admin#t${a.number}`);
    assert.ok(!JSON.stringify(u).includes(a.url.split("#")[1]));
    assert.ok(!JSON.stringify(u).includes("typed@example.com"));
  }
});

test("a ticket leaves every member's updates once one answers, and comes back when the person writes again", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  await s.addMember("user_dro", "Dro");
  const t = await make(s, "Broken", "tok-eve");
  const first = (await updates(s, "tok-dro")).tickets[0].message;
  await answer(s, t, "Try this.", "tok-mark");
  assert.deepEqual((await updates(s, "tok-mark")).tickets, []);
  assert.deepEqual((await updates(s, "tok-dro")).tickets, []);
  await say(s, t, "Still broken.");
  const again = await updates(s, "tok-dro");
  assert.deepEqual(brief(again), [[t.number, "message", "Still broken."]]);
  assert.ok(again.tickets[0].message > first);
});

test("the maker gets support's newest reply with their ticket's own link, also once it is resolved, until they write back", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const t = await make(s, "Broken", "tok-eve");
  assert.deepEqual(await updates(s, "tok-eve"), { ok: true, member: false, tickets: [] });
  await answer(s, t, "Try this.", "tok-mark");
  await answer(s, t, "Or that.", "tok-mark");
  await s.req(`/api/support/tickets/${t.number}`, { method: "PATCH", token: "tok-mark", body: { status: "resolved" } });
  const u = await updates(s, "tok-eve");
  assert.deepEqual(brief(u), [[t.number, "reply", "Or that."]]);
  assert.equal(u.tickets[0].url, t.url);
  await say(s, t, "Thanks.");
  assert.deepEqual((await updates(s, "tok-eve")).tickets, []);
});

test("nobody else sees a reply, a member isn't told of their own, and one from over a month ago is left out", async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  await s.addMember("user_dro", "Dro");
  const eves = await make(s, "Eve's", "tok-eve");
  const marks = await make(s, "Mark's", "tok-mark");
  await answer(s, eves, "For Eve.", "tok-mark");
  await answer(s, marks, "To myself.", "tok-mark");
  assert.deepEqual((await updates(s, "tok-dro")).tickets, []);
  assert.deepEqual((await updates(s, "tok-mark")).tickets, []);
  await answer(s, marks, "From Dro.", "tok-dro");
  assert.deepEqual(brief(await updates(s, "tok-mark")), [[marks.number, "reply", "From Dro."]]);
  s.db.prepare("UPDATE tickets SET issuer = 'https://dev.clerk.accounts.dev' WHERE id = ?1").run(marks.number);
  assert.deepEqual((await updates(s, "tok-mark")).tickets, []);
  s.db.prepare("UPDATE ticket_messages SET created_at = ?1 WHERE ticket_id = ?2").run(new Date(Date.now() - 31 * 86400e3).toISOString(), eves.number);
  assert.deepEqual((await updates(s, "tok-eve")).tickets, []);
});

test("a person removed from the group stops getting tickets at once, and signed out nobody gets any", async () => {
  const s = setup();
  const handle = await s.addMember("user_mark", "Mark");
  await make(s, "Broken");
  assert.equal((await updates(s, "tok-mark")).tickets.length, 1);
  await s.req(`/api/admin/cs-members/${handle}`, { method: "DELETE", token: s.env.ADMIN_TOKEN });
  assert.deepEqual(await updates(s, "tok-mark"), { ok: true, member: false, tickets: [] });
  for (const [token, status] of [[undefined, 401], ["tok-dev", 401], ["tok-down", 503]]) assert.equal((await s.req("/api/support/ticket-updates", { token })).status, status);
  assert.equal((await s.req("/api/support/ticket-updates", { method: "POST", token: "tok-mark" })).status, 405);
});
