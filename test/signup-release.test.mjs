import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { d1 } from "./d1.mjs";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function setup() {
  const migrations = ["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql", "0009_signup_release_mail.sql", "0010_blog_mail.sql"];
  const env = { DB: d1(migrations), IP_SALT: "test-salt", RESEND_API_KEY: "fake-only", RELEASE_MAIL_ENABLED: "true", ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
  env.DB.db.prepare("INSERT INTO release_mail_activation VALUES (1, '2026-12-01T00:00:00.000Z')").run();
  const sent = [];
  let status = 200;
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.resend\.com\/emails(?:\/batch)?$/, "only the fake sender may be used");
    sent.push({ body: JSON.parse(init.body), headers: init.headers });
    return Response.json({ id: "fake-id" }, { status });
  };
  const run = async (fn) => {
    const pending = [];
    const result = await fn({ waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    return result;
  };
  const call = (path, body, form = false) => run((ctx) => worker.fetch(new Request(`https://yoke.is${path}`, {
    method: "POST", headers: { "content-type": form ? "application/x-www-form-urlencoded" : "application/json" },
    body: form ? new URLSearchParams(body) : JSON.stringify(body),
  }), env, ctx));
  return { env, sent, call, cron: () => run((ctx) => worker.scheduled({ cron: "*/15 * * * *" }, env, ctx)), fail: (n) => { status = n; } };
}
const sub = (env, email = "yes@example.com") => env.DB.db.prepare("SELECT * FROM changelog_subscribers WHERE email = ?").get(email);
const entry = (env, sha, at) => env.DB.db.prepare("INSERT INTO changelog_entries (sha, slug, shipped_at, title, summary, bullets, change_type, categories, created_at) VALUES (?, ?, ?, ?, ?, ?, 'feature', '[]', ?)")
  .run(sha.repeat(40), `${sha}-feature`, at, `Feature <${sha}>`, "Useful & safe", '["Try it"]', at);
const release = (env, list) => env.DB.db.prepare("INSERT INTO releases_cache VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json")
  .run(JSON.stringify(list), new Date().toISOString());

test("sign-up: checked choice confirms through existing plumbing; unchecked and omitted choices send nothing", async () => {
  const { env, sent, call } = setup();
  const res = await call("/api/signup", { email: " Yes@Example.COM ", updates: true });
  assert.equal(res.status, 200);
  assert.equal(sub(env).status, "pending");
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /changelog\/confirm\?token=/);
  await call("/api/signup", { email: "no@example.com", updates: false });
  await call("/api/signup", { email: "omitted@example.com" });
  assert.equal(sent.length, 1);
  assert.equal(sub(env, "no@example.com"), undefined);
  assert.equal(env.DB.db.prepare("SELECT initial_updates FROM signups WHERE email = 'no@example.com'").get().initial_updates, 0);
  assert.equal(env.DB.db.prepare("SELECT initial_updates FROM signups WHERE email = 'yes@example.com'").get().initial_updates, 1);
  await call("/api/signup", { email: "yes@example.com", updates: true });
  assert.equal(sent.length, 1, "duplicate sign-up shares confirmation cooldown");
});

test("sign-up: plain form supports checked and unchecked; bad values and unavailable mail are honest", async () => {
  const { env, sent, call } = setup();
  const res = await call("/api/signup", { email: "form@example.com", updates: "on" }, true);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Check your inbox/);
  await call("/api/signup", { email: "off@example.com" }, true);
  assert.equal(sent.length, 1);
  assert.equal((await call("/api/signup", { email: "bad" })).status, 400);
  assert.equal((await call("/api/signup", { email: "a@example.com", updates: "false" })).status, 400);
  delete env.RESEND_API_KEY;
  assert.equal((await call("/api/signup", { email: "a@example.com", updates: true })).status, 503);
  assert.equal((await call("/api/signup", { email: "a@example.com", updates: false })).status, 200);
});

test("release cron: no email before publication; one HTML changelog per release, retry failures, persist dedup and honor unsubscribe", async () => {
  const { env, sent, call, cron, fail } = setup();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('yes@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, ip_hash) VALUES ('pending@example.com', ?, 'pending', '2026-12-01T00:00:00.000Z', 'hash')").run("b".repeat(64));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, []);
  await cron();
  assert.equal(sent.length, 0, "unreleased entries must not email subscribers");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  fail(503);
  await cron();
  assert.equal(sent.length, 1);
  fail(200);
  env.DB.db.prepare("UPDATE release_mail SET attempted_at = '2000-01-01T00:00:00.000Z', retry_at = '2000-01-01T00:00:00.000Z'").run();
  await cron();
  assert.equal(sent.length, 2, "failed delivery retries");
  assert.equal(sent[0].headers["idempotency-key"], sent[1].headers["idempotency-key"]);
  const mail = sent[1].body;
  assert.equal(mail.subject, "What's new in Yoke v1.0.0");
  assert.match(mail.text, /Feature <a>/);
  assert.match(mail.html, /Feature &lt;a&gt;/);
  assert.match(mail.html, /Useful &amp; safe/);
  assert.match(mail.html, /changelog\?item=a-feature/);
  assert.equal(mail.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  // Discard every module's in-memory state: the same database is the only deduplication state.
  const fresh = (await import(`../src/worker.js?restart=${Date.now()}`)).default;
  const pending = [];
  await fresh.scheduled({ cron: "*/15 * * * *" }, env, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  assert.equal(sent.length, 2);
  entry(env, "b", "2026-12-04T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }, { tag: "v1.1.0", published: "2026-12-05T00:00:00.000Z" }]);
  await call("/changelog/unsubscribe", { token: sub(env).token }, true);
  await cron();
  assert.equal(sent.length, 2);
});

test("release cron: a mail the sender accepted but that couldn't be recorded isn't sent again while its lease holds", async () => {
  const { env, sent, cron } = setup();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('yes@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    if (sql.startsWith("UPDATE release_mail SET sent_at")) throw new Error("D1 down");
    return prepare(sql);
  };
  await cron();
  env.DB.prepare = prepare;
  assert.equal(sent.length, 1);
  const row = env.DB.db.prepare("SELECT sent_at, claimed_at, retry_at FROM release_mail").get();
  assert.equal(row.sent_at, null);
  assert.ok(row.claimed_at, "the claim is kept");
  assert.equal(row.retry_at, null, "not handed back for an early retry");
  await cron();
  assert.equal(sent.length, 1, "not sent twice while the lease holds");
});

test("sign-up form: preference is checked by default and is submitted with a native form", () => {
  const html = readFileSync(new URL("../public/signup.html", import.meta.url), "utf8");
  assert.match(html, /action="\/api\/signup"/);
  assert.match(html, /<input[^>]*name="updates"[^>]*type="checkbox"[^>]*checked/);
  assert.match(html, /Send me what’s new/);
});

test("release eligibility: no historical or edit-only mail; leases recover after interruption and concurrent polls share a claim", async () => {
  const { env, sent, call, cron } = setup();
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }, { tag: "v1.1.0", date: "2026-12-05T00:00:00.000Z" }]);
  await call("/api/signup", { email: "yes@example.com", updates: true });
  await call("/changelog/confirm", { token: sub(env).token }, true);
  await cron();
  assert.equal(sent.length, 1, "only confirmation: historical releases and Atom edit dates are excluded");
  env.DB.db.prepare("UPDATE changelog_subscribers SET confirmed_at = '2026-12-04T00:00:00.000Z'").run();
  entry(env, "b", "2026-12-04T12:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }, { tag: "v1.1.0", published: "2026-12-05T00:00:00.000Z" }]);
  await Promise.all([cron(), cron()]);
  assert.equal(sent.length, 2, "concurrent runs send once");
  assert.match(sent[1].body.text, /Feature <b>/);
  assert.doesNotMatch(sent[1].body.text, /Feature <a>/);
  env.DB.db.prepare("UPDATE release_mail SET sent_at = NULL, claimed_at = '2000-01-01T00:00:00.000Z', attempted_at = '2000-01-01T00:00:00.000Z'").run();
  await cron();
  assert.equal(sent.length, 3, "an interrupted claim expires");
  assert.deepEqual(sent[2], sent[1], "recovery keeps the same frozen message and provider key");
});

test("sign-up: origin, rate limit, and streamed body bound are enforced without attempting email", async () => {
  const { env, sent } = setup();
  const post = (headers, body) => worker.fetch(new Request("https://yoke.is/api/signup", { method: "POST", headers, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) }), env, { waitUntil: () => assert.fail("no email") });
  assert.equal((await post({ origin: "https://other.example", "content-type": "application/json" }, JSON.stringify({ email: "a@example.com" }))).status, 403);
  const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(2049)); c.close(); } });
  assert.equal((await post({ "content-type": "application/json" }, stream)).status, 413);
  env.WAITLIST_RL = { limit: async () => ({ success: false }) };
  assert.equal((await post({ "content-type": "application/json" }, JSON.stringify({ email: "a@example.com" }))).status, 429);
  assert.equal(sent.length, 0);
});


test("release mail: delivery stays disabled until explicitly enabled", async () => {
  const { env, sent, cron } = setup();
  delete env.RELEASE_MAIL_ENABLED;
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('yes@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  await cron();
  assert.equal(sent.length, 0);
});


test("first enabled poll: existing subscribers do not receive a backlog of releases", async () => {
  const { env, sent, cron } = setup();
  env.DB = d1(["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql"]);
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('old@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  env.DB.db.exec(readFileSync(new URL("../migrations/0009_signup_release_mail.sql", import.meta.url), "utf8"));
  env.DB.db.exec(readFileSync(new URL("../migrations/0010_blog_mail.sql", import.meta.url), "utf8"));
  await cron();
  assert.equal(sent.length, 0);
});


test("repeat sign-up: an unauthenticated unchecked post cannot rewrite consent or imply unsubscribe", async () => {
  const { env, call } = setup();
  await call("/api/signup", { email: "yes@example.com", updates: true });
  await call("/changelog/confirm", { token: sub(env).token }, true);
  const res = await call("/api/signup", { email: "yes@example.com", updates: false });
  assert.match((await res.json()).message, /To stop existing updates, use the unsubscribe link/);
  assert.equal(env.DB.db.prepare("SELECT initial_updates FROM signups WHERE email = 'yes@example.com'").get().initial_updates, 1);
  assert.equal(sub(env).status, "confirmed");
});

test("empty release: after the sync grace period, send the release link once", async () => {
  const { env, sent, cron } = setup();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('yes@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  release(env, [{ tag: "v1.0.0", published: new Date().toISOString() }]);
  await cron();
  assert.equal(sent.length, 0, "wait for sync");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  await cron();
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /changelog#v1.0.0/);
  await cron();
  assert.equal(sent.length, 1);
});

test("failed addresses: backoff and bounded runs let later subscribers receive their release", async () => {
  const { env, sent, cron, fail } = setup();
  const insert = env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES (?, ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')");
  for (let i = 0; i < 101; i++) insert.run(`person${i}@example.com`, i.toString(16).padStart(64, "0"));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  fail(503);
  await cron();
  assert.equal(sent.length, 100);
  fail(200);
  await cron();
  assert.equal(sent.length, 101);
  assert.deepEqual(sent.at(-1).body.to, ["person100@example.com"]);
  await cron();
  assert.equal(sent.length, 101, "recent failures wait before retrying");
});


test("sender validation errors back off and recover after config is fixed", async () => {
  const { env, sent, cron, fail } = setup();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('yes@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  fail(422);
  await cron();
  const first = env.DB.db.prepare("SELECT * FROM release_mail").get();
  assert.equal(first.claimed_at, null);
  assert.equal(first.sent_at, null);
  assert.equal(first.attempts, 1);
  assert.ok(Date.parse(first.retry_at) - Date.parse(first.attempted_at) >= 15 * 60 * 1000);
  env.DB.db.prepare("UPDATE release_mail SET retry_at = '2000-01-01T00:00:00.000Z'").run();
  await cron();
  const second = env.DB.db.prepare("SELECT * FROM release_mail").get();
  assert.equal(second.attempts, 2);
  assert.ok(Date.parse(second.retry_at) - Date.parse(second.attempted_at) >= 30 * 60 * 1000);
  await cron();
  assert.equal(sent.length, 2);
  fail(200);
  env.DB.db.prepare("UPDATE release_mail SET attempted_at = '2000-01-01T00:00:00.000Z', retry_at = '2000-01-01T00:00:00.000Z'").run();
  await cron();
  assert.equal(sent.length, 3);
  assert.equal(sent[0].headers["idempotency-key"], sent[2].headers["idempotency-key"]);
});


test("activation cutoff preserves the preceding release boundary when selecting entries", async () => {
  const { env, sent, cron } = setup();
  env.DB.db.prepare("UPDATE release_mail_activation SET started_at = '2026-12-03T00:00:00.000Z'").run();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash) VALUES ('yes@example.com', ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash')").run("a".repeat(64));
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  entry(env, "b", "2026-12-04T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-02T12:00:00.000Z" }, { tag: "v1.1.0", published: "2026-12-05T00:00:00.000Z" }]);
  await cron();
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /Feature <b>/);
  assert.doesNotMatch(sent[0].body.text, /Feature <a>/);
});

test("release mail goes only to addresses confirmed for the changelog, not to blog-only subscribers", async () => {
  const { env, sent, cron } = setup();
  const add = env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, confirmed_at, ip_hash, changelog, blog) VALUES (?, ?, 'confirmed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'hash', ?, ?)");
  add.run("changelog@example.com", "a".repeat(64), "on", "none");
  add.run("blog-only@example.com", "b".repeat(64), "none", "on");
  add.run("asked@example.com", "c".repeat(64), "asked", "on");
  entry(env, "a", "2026-12-02T00:00:00.000Z");
  release(env, [{ tag: "v1.0.0", published: "2026-12-03T00:00:00.000Z" }]);
  await cron();
  assert.deepEqual(sent.map((m) => m.body.to).flat(), ["changelog@example.com"]);
});
