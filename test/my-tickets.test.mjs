// GET /api/support/my-tickets: a signed-in person's own tickets and each one's status, and nobody else's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./support-env.mjs";

// A ticket from the public form, typed with `email`, signed out unless `token` signs it in.
const make = async (s, subject, email, token) =>
  (await s.req("/api/tickets", { method: "POST", token, body: { email, subject, message: `About ${subject}` } })).body;
const subjects = (r) => r.body.tickets.map((t) => t.subject);

test("a signed-in person sees the tickets made from their account and older ones to an address they verified, newest change first", async () => {
  const s = setup();
  const own = await make(s, "Made signed in", "typed@example.com", "tok-mark");
  await make(s, "Old one", "Mark@Work.Example", undefined);
  await make(s, "Old one at a typed address", "mark.typed@example.com", undefined);
  await make(s, "Dro's", "dro@example.com", "tok-dro");
  await make(s, "Someone else's", "eve@example.com", undefined);
  // Another account's ticket at Mark's address is that account's, not Mark's.
  const eves = await make(s, "Eve's, at Mark's address", "x@example.com", "tok-eve");
  s.db.prepare("UPDATE tickets SET email = 'mark@example.com' WHERE id = ?1").run(eves.number);
  // Mark's user id on a development instance is someone else.
  const dev = await make(s, "Same user id, other instance", "y@example.com", "tok-dro");
  s.db.prepare("UPDATE tickets SET user_id = 'user_mark', issuer = 'https://dev.clerk.accounts.dev', email = 'mark@example.com' WHERE id = ?1").run(dev.number);
  s.db.prepare("UPDATE tickets SET status = 'awaiting_user', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = ?1").run(own.number);

  const r = await s.req("/api/support/my-tickets", { token: "tok-mark" });
  assert.equal(r.status, 200);
  assert.deepEqual(subjects(r), ["Made signed in", "Old one"]);
  assert.deepEqual(r.body.tickets[0], {
    number: own.number, subject: "Made signed in", status: "awaiting_user", type: null,
    created_at: r.body.tickets[0].created_at, updated_at: "2030-01-01T00:00:00.000Z", url: own.url, signed_in: true,
  });
  assert.equal(r.body.tickets[1].status, "awaiting_support");
  assert.equal(r.body.tickets[1].signed_in, false, "matched by address, so it says so");
  assert.equal(r.body.more, false);
  assert.deepEqual(subjects(await s.req("/api/support/my-tickets", { token: "tok-dro" })), ["Dro's"]);
  // Eve's account has no verified address here: only what she made signed in.
  assert.deepEqual(subjects(await s.req("/api/support/my-tickets", { token: "tok-eve" })), ["Eve's, at Mark's address"]);
});

test("signed out, from an untrusted instance, or with the sign-in check down, nobody's tickets are listed", async () => {
  const s = setup();
  await make(s, "Mark's", "mark@example.com", "tok-mark");
  for (const [token, status, error] of [[undefined, 401, "sign_in_required"], ["tok-nobody", 401, "sign_in_required"], ["tok-dev", 401, "sign_in_required"], ["tok-ban", 401, "sign_in_required"], ["tok-down", 503, "unavailable"]]) {
    const r = await s.req("/api/support/my-tickets", { token });
    assert.equal(r.status, status, token);
    assert.deepEqual(r.body, { ok: false, error }, token);
  }
  assert.equal((await setup({ identity: false }).req("/api/support/my-tickets", { token: "tok-mark" })).status, 503);
  assert.equal((await s.req("/api/support/my-tickets", { method: "POST", token: "tok-mark" })).status, 405);
});

test("a signed-out person still opens a ticket by its secret link", async () => {
  const s = setup();
  const t = await make(s, "Mark's", "mark@example.com", "tok-mark");
  const r = await s.req("/api/tickets/thread", { headers: { "x-ticket-token": t.token } });
  assert.equal(r.status, 200);
  assert.equal(r.body.ticket.subject, "Mark's");
});

test("a long list stops at 100 and says there are more", async () => {
  const s = setup();
  for (let i = 0; i < 101; i++) await make(s, `T${i}`, "mark@example.com", undefined);
  const r = await s.req("/api/support/my-tickets", { token: "tok-mark" });
  assert.equal(r.body.tickets.length, 100);
  assert.equal(r.body.more, true);
});

test("yoke.is/support/mine is served by the Worker with Clerk from the trusted issuer and the admin page's policy", async () => {
  const { env } = setup();
  const worker = (await import("../src/worker.js")).default;
  for (const path of ["/support/mine", "/support/mine/"]) {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`), env, {});
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<script defer crossorigin="anonymous" data-clerk-publishable-key="pk_live_Y2xlcmsueW9rZS5pcyQ" src="https:\/\/clerk\.yoke\.is\/npm\/@clerk\/clerk-js@6\/dist\/clerk\.browser\.js"><\/script>/);
    assert.match(html, /<script src="\/my-tickets\.js" defer><\/script>/);
    assert.doesNotMatch(html, /<script>|\son\w+=/, "no inline script");
    assert.equal(res.headers.get("content-security-policy"),
      "default-src 'self'; script-src 'self' https://clerk.yoke.is; connect-src 'self' https://clerk.yoke.is; worker-src 'self' blob:; " +
      "style-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
  }
  assert.equal((await worker.fetch(new Request("https://yoke.is/support/mine", { method: "POST" }), env, {})).status, 405);
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8"), /run_worker_first = \[[^\]]*"\/support\/mine", "\/support\/mine\/"/);
});
