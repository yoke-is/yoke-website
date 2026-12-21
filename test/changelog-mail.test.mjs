// Run: node --test test/*.test.mjs. Changelog email against real SQLite with the real migrations; Resend
// is faked by replacing fetch.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { DIGEST_CRON } from "../src/digest.js";
import { digestMail, sendNewEntries } from "../src/changelog-mail.js";
import { d1 } from "./d1.mjs";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Every request to Resend, answered 200 unless `status` says otherwise.
function resend(status = 200) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(status === 200 ? { id: "re_1", data: [] } : { message: "down" }), { status });
  };
  return calls;
}

const mkEnv = (o = {}) => ({
  ASSETS: { fetch: async () => new Response("asset") }, DB: d1(), IP_SALT: "salt", RESEND_API_KEY: "re_test", MAIL_FROM: "Yoke <hello@yoke.is>", ...o,
});
function mkCtx() {
  const pending = [];
  return { waitUntil: (p) => pending.push(p), settle: () => Promise.all(pending) };
}
async function call(env, path, init = {}) {
  const ctx = mkCtx();
  const res = await worker.fetch(new Request(`https://yoke.is${path}`, init), env, ctx);
  await ctx.settle();
  return res;
}
const subscribe = (env, email = "Someone@Example.com", headers = {}) => call(env, "/api/changelog/subscribe", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ email }),
});
const row = (env, email = "someone@example.com") => env.DB.db.prepare("SELECT * FROM changelog_subscribers WHERE email = ?").get(email);
const form = (body) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });

// ---- Subscribe ----------------------------------------------------------------------------------------

test("subscribe: a new address is pending and gets one confirm link; the answer never says more", async () => {
  const env = mkEnv();
  const calls = resend();
  const res = await subscribe(env, undefined, { "cf-connecting-ip": "203.0.113.1" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, message: "Check your inbox for a link to confirm. Nothing else is sent until you do." });
  const r = row(env);
  assert.equal(r.status, "pending");
  assert.match(r.token, /^[0-9a-f]{64}$/);
  assert.match(r.ip_hash, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify(r), /203\.0\.113\.1/, "no raw IP stored");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.deepEqual(calls[0].body.to, ["someone@example.com"]);
  assert.match(calls[0].body.text, new RegExp(`https://yoke\\.is/changelog/confirm\\?token=${r.token}`));

  // Again within 10 minutes: no second email. Confirmed: no email at all. Same answer every time.
  assert.equal((await subscribe(env)).status, 200);
  assert.equal(calls.length, 1);
  env.DB.db.prepare("UPDATE changelog_subscribers SET confirm_sent_at = '2000-01-01T00:00:00Z'").run();
  await subscribe(env);
  assert.equal(calls.length, 2, "after the cooldown the link is sent again");
  env.DB.db.prepare("UPDATE changelog_subscribers SET status = 'confirmed', changelog = 'on', confirm_sent_at = '2000-01-01T00:00:00Z'").run();
  const again = await subscribe(env);
  assert.deepEqual(await again.json(), { ok: true, message: "Check your inbox for a link to confirm. Nothing else is sent until you do." });
  assert.equal(calls.length, 2);
});

test("subscribe: refuses other sites, bad addresses, too much, too often, and runs without mail or salt", async () => {
  resend();
  assert.equal((await subscribe(mkEnv(), "a@b.co", { origin: "https://evil.example" })).status, 403);
  assert.equal((await subscribe(mkEnv(), "not-an-email")).status, 400);
  assert.equal((await subscribe(mkEnv({ RESEND_API_KEY: undefined }))).status, 503);
  assert.equal((await subscribe(mkEnv({ IP_SALT: undefined }))).status, 503);
  const big = await call(mkEnv(), "/api/changelog/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "a".repeat(3000) }) });
  assert.equal(big.status, 413);
  const keys = [];
  const limited = await subscribe(mkEnv({ WAITLIST_RL: { limit: async ({ key }) => { keys.push(key); return { success: false }; } } }));
  assert.equal(limited.status, 429);
  assert.match(keys[0], /^changelog:[0-9a-f]{64}$/, "its own key space, apart from the waitlist's");
  assert.equal((await call(mkEnv(), "/api/changelog/subscribe")).status, 405);
});

test("subscribe: a confirm link that fails to send can be asked for again at once", async () => {
  const env = mkEnv();
  const calls = resend(500);
  await subscribe(env);
  assert.equal(row(env).confirm_sent_at, null, "the cooldown is given back");
  resend();
  await subscribe(env);
  assert.ok(row(env).confirm_sent_at);
  assert.equal(calls.length, 1);
});

test("subscribe: a form post without JavaScript gets a page", async () => {
  resend();
  const env = mkEnv();
  const res = await call(env, "/api/changelog/subscribe", form({ email: "someone@example.com" }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  assert.match(res.headers.get("content-security-policy"), /default-src 'self'/);
  assert.match(await res.text(), /Check your inbox for a link to confirm/);
  const bad = await call(env, "/api/changelog/subscribe", form({ email: "nope" }));
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /Not subscribed: that doesn’t look like a complete email address/);
});

// ---- Confirm and unsubscribe --------------------------------------------------------------------------

test("confirm: opening the link changes nothing; the button confirms", async () => {
  resend();
  const env = mkEnv();
  await subscribe(env);
  const { token } = row(env);
  const get = await call(env, `/changelog/confirm?token=${token}`);
  assert.equal(get.status, 200);
  const html = await get.text();
  assert.match(html, /<form method="post" action="\/changelog\/confirm">/);
  assert.match(html, new RegExp(`name="token" value="${token}"`));
  assert.equal(row(env).status, "pending", "a mail scanner following the link confirms nothing");
  const res = await call(env, "/changelog/confirm", form({ token }));
  assert.equal(res.status, 200);
  assert.match(await res.text(), /You’re subscribed/);
  assert.equal(row(env).status, "confirmed");
  assert.ok(row(env).confirmed_at);
});

test("confirm and unsubscribe: bad and unknown links say so", async () => {
  const env = mkEnv();
  assert.equal((await call(env, "/changelog/confirm?token=abc")).status, 400);
  assert.equal((await call(env, "/changelog/confirm", form({ token: "f".repeat(64) }))).status, 404);
  assert.equal((await call(env, "/changelog/unsubscribe", form({ token: "<script>" }))).status, 400);
  assert.equal((await call(env, "/changelog/unsubscribe?token=x", { method: "PUT" })).status, 405);
  assert.equal((await call(env, `/changelog/confirm?token=${"a".repeat(64)}`, { method: "HEAD" })).status, 200, "link checkers probe with HEAD");
  const big = await call(env, "/changelog/unsubscribe", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "content-length": "9999" }, body: "x".repeat(9999) });
  assert.equal(big.status, 413);
  assert.match(await big.text(), /That request was too large/);
  // A streamed body with no length is cut off at the limit too.
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < 5; i++) c.enqueue(new TextEncoder().encode("x".repeat(1000))); c.close(); } });
  const chunked = await call(env, "/changelog/unsubscribe", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: stream, duplex: "half" });
  assert.equal(chunked.status, 413);
});

test("unsubscribe: the button, and one-click from the mail client; subscribing again starts over", async () => {
  const calls = resend();
  const env = mkEnv();
  await subscribe(env);
  const { token } = row(env);
  await call(env, "/changelog/confirm", form({ token }));
  const page = await call(env, `/changelog/unsubscribe?token=${token}`);
  assert.match(await page.text(), /<button type="submit" class="cl-button">Unsubscribe<\/button>/);
  assert.equal(row(env).status, "confirmed");

  // RFC 8058: the client posts List-Unsubscribe=One-Click to the header's URL, token in the query.
  const one = await call(env, `/changelog/unsubscribe?token=${token}`, form({ "List-Unsubscribe": "One-Click" }));
  assert.equal(one.status, 200);
  assert.equal(row(env).status, "unsubscribed");

  env.DB.db.prepare("UPDATE changelog_subscribers SET confirm_sent_at = '2000-01-01T00:00:00Z'").run();
  await subscribe(env);
  assert.equal(calls.length, 2, "a new confirm link");
  assert.equal(row(env).status, "unsubscribed", "still off until confirmed");
  await call(env, "/changelog/confirm", form({ token }));
  assert.equal(row(env).status, "confirmed");
  assert.equal(row(env).unsubscribed_at, null);
});

// ---- New entries by email -----------------------------------------------------------------------------

// An entry yoke.is received at `at` (created_at); `notified` marks it history (backfill).
const addEntry = (env, sha, o = {}) => env.DB.db.prepare(
  "INSERT INTO changelog_entries (sha, slug, pr, shipped_at, title, summary, bullets, change_type, categories, created_at, notified_at) VALUES (?, ?, 1, ?, ?, 'It works.', ?, 'feature', '[\"board\"]', ?, ?)",
).run(sha.repeat(40), `${sha.repeat(7)}-t`, o.shipped ?? o.at ?? "2026-12-12T18:00:00Z", o.title ?? `Change ${sha}`, JSON.stringify(o.bullets ?? ["One"]), o.at ?? "2026-12-12T18:00:00Z", o.notified ?? null);
const addSub = (env, email, status, through = "") => env.DB.db.prepare(
  "INSERT INTO changelog_subscribers (email, token, status, created_at, ip_hash, sent_through) VALUES (?, ?, ?, '2026-12-01T00:00:00Z', 'h', ?)",
).run(email, email[0].repeat(64), status, through);
const through = (env, email) => env.DB.db.prepare("SELECT sent_through FROM changelog_subscribers WHERE email = ?").get(email).sent_through;

test("new entries: one email per confirmed subscriber with what's new to them, and their own unsubscribe link", async () => {
  const env = mkEnv();
  addEntry(env, "a", { at: "2026-12-12T18:00:00.000Z" });
  addEntry(env, "b", { at: "2026-12-12T19:00:00.000Z", bullets: [] });
  addEntry(env, "c", { at: "2026-12-12T17:00:00.000Z", notified: "2026-12-12T17:00:00.000Z" });   // history (backfill)
  addSub(env, "ann@example.com", "confirmed");
  addSub(env, "bob@example.com", "confirmed", "2026-12-12T18:00:00.000Z");   // already had a
  addSub(env, "pat@example.com", "pending");
  addSub(env, "uma@example.com", "unsubscribed");
  const calls = resend();
  assert.deepEqual(await sendNewEntries(env), { subscribers: 2, sent: 2, failed: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails/batch");
  assert.equal(calls[0].headers["x-batch-validation"], "permissive", "one refused address doesn't stop the rest");
  const [ann, bob] = calls[0].body;
  assert.deepEqual([ann.to, bob.to], [["ann@example.com"], ["bob@example.com"]]);
  assert.equal(ann.subject, "2 new things in Yoke");
  assert.ok(ann.text.indexOf("Change b") < ann.text.indexOf("Change a"), "newest first");
  assert.match(ann.text, /https:\/\/yoke\.is\/changelog\?item=aaaaaaa-t/);
  assert.doesNotMatch(ann.text, /Change c/);
  assert.equal(bob.subject, "New in Yoke: Change b");
  assert.match(ann.text, /Unsubscribe: https:\/\/yoke\.is\/changelog\/unsubscribe\?token=a{64}/);
  assert.doesNotMatch(ann.text, /b{64}/, "nobody gets another's link");
  assert.deepEqual(ann.headers, { "List-Unsubscribe": `<https://yoke.is/changelog/unsubscribe?token=${"a".repeat(64)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  assert.equal(through(env, "ann@example.com"), "2026-12-12T19:00:00.000Z");
  assert.equal(through(env, "pat@example.com"), "");

  assert.deepEqual(await sendNewEntries(env), { subscribers: 0, sent: 0 }, "nothing twice");
  assert.equal(calls.length, 1);
});

test("new entries: a new subscriber gets only what ships after they confirm", async () => {
  const calls = resend();
  const env = mkEnv();
  addEntry(env, "a", { at: "2026-12-12T18:00:00.000Z" });
  await subscribe(env);
  await call(env, "/changelog/confirm", form({ token: row(env).token }));
  assert.equal(through(env, "someone@example.com"), "2026-12-12T18:00:00.000Z");
  assert.deepEqual(await sendNewEntries(env), { subscribers: 0, sent: 0 });
  addEntry(env, "d", { at: "2026-12-12T20:00:00.000Z" });
  await sendNewEntries(env);
  const mail = calls.at(-1).body[0];
  assert.equal(mail.subject, "New in Yoke: Change d");
});

test("new entries: only history since last time moves the place along without an email", async () => {
  const env = mkEnv();
  addEntry(env, "c", { at: "2026-12-12T17:00:00.000Z", notified: "2026-12-12T17:00:00.000Z" });
  addSub(env, "ann@example.com", "confirmed");
  const calls = resend();
  assert.deepEqual(await sendNewEntries(env), { subscribers: 1, sent: 0, failed: 0 });
  assert.equal(calls.length, 0);
  assert.equal(through(env, "ann@example.com"), "2026-12-12T17:00:00.000Z");
});

test("new entries: a failed batch goes again next run; batches that went out don't", async () => {
  const env = mkEnv();
  addEntry(env, "a", { at: "2026-12-12T18:00:00.000Z" });
  for (let i = 0; i < 150; i++) {
    env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, ip_hash) VALUES (?, ?, 'confirmed', 'x', 'h')")
      .run(`s${i}@example.com`, i.toString(16).padStart(64, "0"));
  }
  const bodies = [];
  let n = 0;
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body).length);
    return ++n === 2 ? new Response("down", { status: 500 }) : Response.json({ data: [] });
  };
  assert.deepEqual(await sendNewEntries(env), { subscribers: 150, sent: 99, failed: 51 });
  assert.deepEqual(bodies, [99, 51], "99 a batch: D1 binds 100 parameters and a claim needs one more");
  const waiting = env.DB.db.prepare("SELECT count(*) n FROM changelog_subscribers WHERE sent_through = ''").get().n;
  assert.equal(waiting, 51, "the failed batch keeps its place");
  assert.deepEqual(await sendNewEntries(env), { subscribers: 51, sent: 51, failed: 0 });
  assert.deepEqual(bodies, [99, 51, 51]);
});

test("new entries: refused addresses aren't counted as sent; an unsubscribe mid-run is honored; a retry reuses its key", async () => {
  const env = mkEnv();
  addEntry(env, "a", { at: "2026-12-12T18:00:00.000Z" });
  addSub(env, "ann@example.com", "confirmed");
  addSub(env, "bob@example.com", "confirmed");
  const keys = [];
  let answer = () => Response.json({ data: [{ id: "1" }], errors: [{ index: 1, message: "invalid" }] });
  globalThis.fetch = async (url, init) => { keys.push(init.headers["idempotency-key"]); return answer(); };
  // Bob unsubscribes between the run's lookup and its claim.
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => {
    if (/^UPDATE changelog_subscribers SET sent_through = \?1 WHERE id IN/.test(sql)) env.DB.db.prepare("UPDATE changelog_subscribers SET status = 'unsubscribed' WHERE email = 'bob@example.com'").run();
    return prepare(sql);
  };
  const r = await sendNewEntries(env);
  env.DB.prepare = prepare;
  assert.deepEqual(r, { subscribers: 2, sent: 0, failed: 0 }, "ann's address was refused; bob wasn't mailed");
  assert.match(keys[0], /^changelog-[0-9a-f]{40}$/);

  const again = mkEnv();
  addEntry(again, "a", { at: "2026-12-12T18:00:00.000Z" });
  addSub(again, "ann@example.com", "confirmed");
  answer = () => new Response("down", { status: 503 });
  await sendNewEntries(again);
  answer = () => Response.json({ data: [{ id: "1" }] });
  await sendNewEntries(again);
  assert.equal(keys[1], keys[2], "the same subscribers and news retry under the same key");
  addEntry(again, "b", { at: "2026-12-12T19:00:00.000Z" });
  await sendNewEntries(again);
  assert.notEqual(keys[3], keys[2], "different mail, different key");
});

test("new entries: a failed give-back is logged and the run goes on", async () => {
  const env = mkEnv();
  addEntry(env, "a", { at: "2026-12-12T18:00:00.000Z" });
  addSub(env, "ann@example.com", "confirmed");
  resend(500);
  env.DB.batch = async () => { throw new Error("D1 down"); };
  assert.deepEqual(await sendNewEntries(env), { subscribers: 1, sent: 0, failed: 0, lost: 1 });
});

test("new entries: a long gap lists the 20 newest and says how many more", async () => {
  const entries = Array.from({ length: 23 }, (_, i) => ({ slug: `s${i}`, title: `T${i}`, summary: "x", bullets: [] }));
  const { subject, text } = digestMail(entries, "t");
  assert.equal(subject, "23 new things in Yoke");
  assert.equal(text.match(/\/changelog\?item=/g).length, 20);
  assert.match(text, /…and 3 more\./);
  assert.equal(digestMail([entries[0]], "t").subject, "New in Yoke: T0");
});

test("new entries: no mail key sends nothing", async () => {
  assert.deepEqual(await sendNewEntries(mkEnv({ RESEND_API_KEY: undefined })), { skipped: "no RESEND_API_KEY" });
});

test("cron: release polling leaves unpublished entries alone; the daily cron still sends the digest", async () => {
  const env = mkEnv();
  addEntry(env, "a");
  addSub(env, "ann@example.com", "confirmed");
  const calls = resend();
  const run = async (cron) => { const ctx = mkCtx(); await worker.scheduled({ cron }, env, ctx); await ctx.settle(); };
  await run(DIGEST_CRON);
  assert.equal(through(env, "ann@example.com"), "");
  assert.ok(calls.every((c) => !c.url.endsWith("/emails/batch")));
  await run("*/15 * * * *");
  assert.equal(calls.filter((c) => c.url.endsWith("/emails/batch")).length, 0);
});

test("page: the subscribe form posts to the API and works without JavaScript", async () => {
  globalThis.fetch = async () => new Response("<feed></feed>");
  const html = await (await call(mkEnv(), "/changelog")).text();
  assert.match(html, /<form class="cl-subscribe" method="post" action="\/api\/changelog\/subscribe">/);
  assert.match(html, /<input id="cl-email" name="email" type="email" autocomplete="email" required/);
  assert.match(html, /<a href="\/changelog\/rss\.xml">RSS feed<\/a>/);
});

test("worker.js exports only what workerd accepts from a main module: functions and objects", async () => {
  const mod = await import("../src/worker.js");
  for (const [name, value] of Object.entries(mod)) {
    assert.ok(typeof value === "function" || (typeof value === "object" && value !== null), `${name} is a ${typeof value}`);
  }
});
