// Run: node --test test/logs.test.mjs. Secret log links against real SQLite with the real migration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { LIVE_LINKS, MAX_LOG, NEW_LINKS, STORED_LINKS, handleMakeLog, purgeLogs } from "../src/logs.js";
import { d1 } from "./d1.mjs";
import { sha256Hex } from "../src/worker.js";

const TEXT = "Yoke 9.9.9\nmacos\n\nyoke: planted-line-é one\n";
const DAY = 86400e3;

function setup({ limit = Infinity, salt = "salt" } = {}) {
  const keys = [];
  const env = { DB: d1(["0018_logs.sql", "0026_log_upload_cancellations.sql"]), IP_SALT: salt,
    TICKETS_RL: { limit: async ({ key }) => ({ success: keys.push(key) <= limit }) } };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const request = (path, { method = "GET", body, headers = {} } = {}) => new Request(`https://yoke.is${path}`, {
    method, headers: { "cf-connecting-ip": "203.0.113.9", ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const live = (path, init) => worker.fetch(request(path, init), env, ctx);
  // Links are made here whichever way NEW_LINKS is set; `live` is what the site itself answers.
  const req = (path, init) => (path === "/api/logs" || path === "/api/log-uploads" ? handleMakeLog(request(path, init), env, true, path === "/api/log-uploads") : live(path, init));
  const make = async (text = TEXT, headers) => {
    const res = await req("/api/logs", { method: "POST", body: { text }, headers });
    return { status: res.status, ...(await res.json()) };
  };
  return { env, req, live, make, keys, ctx, pending };
}
const path = (url) => new URL(url).pathname;
const rows = (env) => env.DB.db.prepare("SELECT * FROM logs").all();

test("a Mac that lost the upload answer deletes the stored row using its saved capability alone", async () => {
  const { env, req, make } = setup();
  const other = await make("keep this");
  const token = "c".repeat(48);
  const delete_hash = await sha256Hex(`yoke-logs-delete:${token}`);
  // The response is discarded after the real handler and SQLite stored the upload.
  const lost = await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash } });
  assert.equal(lost.status, 200);
  assert.equal(rows(env).length, 2);
  assert.equal(rows(env).filter((r) => r.delete_hash === delete_hash).length, 1);
  const del = (bearer) => req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${bearer}` } });
  assert.equal((await del("d".repeat(48))).status, 200);
  assert.equal(rows(env).length, 2, "an unrelated capability deletes nothing");
  assert.equal((await del(token)).status, 200);
  assert.equal(rows(env).length, 1, "the lost upload's row is gone");
  assert.equal(await (await req(path(other.url))).text(), "keep this");
  assert.equal((await del(token)).status, 200, "safe to repeat after losing the delete answer too");
  assert.equal((await req("/api/log-uploads", { method: "DELETE" })).status, 404);
});

test("invalid client delete hashes are refused, and deletion still works while new links are off", async () => {
  const { env, req, live } = setup();
  assert.equal((await req("/api/log-uploads", { method: "POST", body: { text: TEXT } })).status, 400);
  for (const delete_hash of [null, 7, "x".repeat(64), "a".repeat(63), "A".repeat(64)]) {
    assert.equal((await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash } })).status, 400);
  }
  assert.equal(rows(env).length, 0);
  const token = "e".repeat(48);
  await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash: await sha256Hex(`yoke-logs-delete:${token}`) } });
  assert.equal((await live("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${token}` } })).status, 200);
  assert.equal(rows(env).length, 0);
  env.DB = { prepare: () => { throw new Error("offline"); } };
  assert.equal((await req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${token}` } })).status, 503);
});

test("deleting before an uncertain upload arrives prevents it being stored later", async () => {
  const { env, req } = setup();
  const token = "f".repeat(48);
  const delete_hash = await sha256Hex(`yoke-logs-delete:${token}`);
  const del = () => req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
  assert.equal((await del()).status, 200);
  const late = await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash } });
  assert.deepEqual([late.status, await late.json()], [409, { ok: false, error: "upload_cancelled" }]);
  assert.equal(rows(env).length, 0);
  assert.equal((await del()).status, 200);
  await purgeLogs(env, Date.now() + 8 * DAY);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM log_upload_cancellations").get().n, 0);
});

test("cancellation receipts are bounded and a full store never falsely confirms deletion", async () => {
  const limited = setup({ limit: 0 });
  assert.equal((await limited.req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${"a".repeat(48)}` } })).status, 429);
  assert.equal(limited.env.DB.db.prepare("SELECT count(*) AS n FROM log_upload_cancellations").get().n, 0);
  const { env, req } = setup();
  env.DB.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${STORED_LINKS})
    INSERT INTO log_upload_cancellations SELECT 'hash' || i, '2999-01-01T00:00:00.000Z' FROM n`);
  const res = await req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${"a".repeat(48)}` } });
  assert.equal(res.status, 503);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM log_upload_cancellations").get().n, STORED_LINKS);
});

test("a link serves the text exactly, as plain text that is never indexed, cached or run", async () => {
  const { req, make } = setup();
  const made = await make();
  assert.equal(made.status, 200);
  assert.match(made.url, /^https:\/\/yoke\.is\/logs\/[0-9a-f]{48}$/);
  assert.match(made.delete_token, /^[0-9a-f]{48}$/);
  assert.ok(Math.abs(Date.parse(made.expires_at) - Date.now() - 7 * DAY) < 60e3);
  const res = await req(path(made.url));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), TEXT);
  assert.equal(res.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.match(res.headers.get("content-security-policy"), /sandbox/);
  const head = await req(path(made.url), { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});

test("while new links are off a post is told so and stores nothing, and links already made still open and delete", async () => {
  const { env, req, live, make, keys } = setup();
  const made = await make();
  const asked = keys.length;
  const post = { method: "POST", body: { text: TEXT } };
  const off = await handleMakeLog(new Request("https://yoke.is/api/logs", { method: "POST", body: JSON.stringify(post.body) }), env, false);
  assert.deepEqual([off.status, await off.json()], [503, { ok: false, error: "not_available_yet" }]);
  assert.deepEqual([rows(env).length, keys.length], [1, asked]);
  assert.equal((await live("/api/logs", post)).status, NEW_LINKS ? 200 : 503, "the site follows NEW_LINKS");
  assert.equal(await (await req(path(made.url))).text(), TEXT);
  assert.equal((await req(path(made.url), { method: "DELETE", headers: { authorization: `Bearer ${made.delete_token}` } })).status, 200);
  assert.equal((await req(path(made.url))).status, 404);
});

test("what is stored holds neither the text nor a token", async () => {
  const { env, make } = setup();
  const made = await make();
  const stored = JSON.stringify(rows(env));
  for (const s of ["planted-line", btoa("planted-line"), made.url.split("/").pop(), made.delete_token, "203.0.113.9"]) {
    assert.ok(!stored.includes(s), s);
  }
});

test("a deleted link shows nothing, and only its delete token deletes it", async () => {
  const { env, req, make } = setup();
  const [a, b] = [await make(), await make("other")];
  const del = (url, token) => req(path(url), { method: "DELETE", headers: token ? { authorization: `Bearer ${token}` } : {} });
  // Neither no token, the link's own, nor another link's delete token.
  for (const t of [null, a.url.split("/").pop(), b.delete_token]) assert.equal((await del(a.url, t)).status, 404);
  assert.equal(await (await req(path(a.url))).text(), TEXT);
  assert.equal((await del(a.url, a.delete_token)).status, 200);
  const gone = await req(path(a.url));
  assert.equal(gone.status, 404);
  assert.ok(!(await gone.text()).includes("planted-line"));
  assert.match(gone.headers.get("x-robots-tag"), /noindex/);
  assert.equal(rows(env).length, 1);
  assert.equal(await (await req(path(b.url))).text(), "other");
});

test("an expired link shows nothing even before the purge, and the purge takes only expired rows", async () => {
  const { env, req, make } = setup();
  const [old, live] = [await make(), await make("live")];
  const oldest = rows(env)[0];
  env.DB.db.prepare("UPDATE logs SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1).toISOString(), oldest.id);
  const res = await req(path(old.url));
  assert.equal(res.status, 404);
  assert.ok(!(await res.text()).includes("planted-line"));
  assert.equal(await purgeLogs(env), 1);
  assert.equal(rows(env).length, 1);
  assert.equal(await (await req(path(live.url))).text(), "live");
});

test("both crons purge expired links", async () => {
  for (const cron of ["0 10 * * *", "*/15 * * * *"]) {
    const { env, make, ctx, pending } = setup();
    await make();
    env.DB.db.exec("UPDATE logs SET expires_at = '2000-01-01T00:00:00.000Z'");
    await worker.scheduled({ cron }, env, ctx);
    await Promise.allSettled(pending);
    assert.equal(rows(env).length, 0, cron);
  }
});

test("bad, empty, oversized and cross-site posts make no link", async () => {
  const { env, req, make } = setup();
  for (const text of ["", "  \n", 7, null]) assert.equal((await make(text)).status, 400);
  assert.equal((await make("x".repeat(MAX_LOG + 1))).status, 413);
  assert.equal((await make("é".repeat(MAX_LOG / 2 + 1))).status, 413);
  assert.equal((await make(TEXT, { origin: "https://evil.example" })).status, 403);
  assert.equal((await req("/api/logs", { method: "POST", body: "{" })).status, 400);
  assert.equal((await req("/api/logs", { method: "POST", body: "null" })).status, 400);
  assert.equal((await req("/api/logs")).status, 405);
  assert.equal(rows(env).length, 0);
  // The largest the app sends, with every character escaped in JSON, fits.
  assert.equal((await make("x" + "\u0001".repeat(MAX_LOG - 1))).status, 200);
});

test("the rate limit is its own, and a sender keeps at most LIVE_LINKS live links", async () => {
  const limited = setup({ limit: 0 });
  assert.equal((await limited.make()).status, 429);
  assert.match(limited.keys[0], /^logs:/);
  assert.equal((await setup({ salt: "" }).make()).status, 503);
  const { env, req, make } = setup();
  const all = await Promise.all(Array.from({ length: LIVE_LINKS + 3 }, () => make()));
  assert.equal(all.filter((m) => m.status === 200).length, LIVE_LINKS);
  assert.equal(all.filter((m) => m.status === 429 && m.error === "too_many_links").length, 3);
  assert.equal((await make(TEXT, { "cf-connecting-ip": "203.0.113.10" })).status, 200);
  // Deleting one makes room for another.
  const one = all.find((m) => m.status === 200);
  await req(path(one.url), { method: "DELETE", headers: { authorization: `Bearer ${one.delete_token}` } });
  assert.equal((await make()).status, 200);
  assert.equal(rows(env).length, LIVE_LINKS + 1);
});

test("both limits count an IPv6 sender by its /64, however the address is written, and IPv4 by the address", async () => {
  const { env, make, keys } = setup();
  const from = (ip) => make(TEXT, { "cf-connecting-ip": ip });
  for (let i = 1; i <= LIVE_LINKS; i++) assert.equal((await from(`2001:db8:0:7:${i.toString(16)}::${i}`)).status, 200);
  for (const ip of ["2001:db8:0:7::", "2001:0DB8:0000:0007:ffff:ffff:ffff:ffff", "2001:db8::7:1:2:3:4"]) {
    assert.equal((await from(ip)).error, "too_many_links", ip);
  }
  assert.equal(new Set(keys).size, 1);
  assert.equal(new Set(rows(env).map((r) => r.ip_hash)).size, 1);
  // The next /64, short forms of others, and IPv4 written as IPv6 are each their own sender.
  const others = ["2001:db8:0:8::1", "2001:db8::1", "::1", "::ffff:203.0.113.9", "::ffff:203.0.113.10"];
  for (const ip of others) assert.equal((await from(ip)).status, 200, ip);
  assert.equal(new Set(keys).size, 1 + others.length);
  await from("203.0.113.9");
  assert.equal(new Set(keys).size, 1 + others.length);
});

test("the site stores at most STORED_LINKS links in all, and says so", async () => {
  const { env, req, make } = setup();
  const from = (i) => make(TEXT, { "cf-connecting-ip": `198.51.100.${i}` });
  env.DB.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${STORED_LINKS - 1})
    INSERT INTO logs SELECT 'row' || i, 'd', 'iv', 'text', 'ip' || i, '2026-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z' FROM n`);
  const all = await Promise.all([1, 2, 3].map(from));
  const made = all.filter((m) => m.status === 200);
  assert.equal(made.length, 1);
  assert.deepEqual(all.filter((m) => m.status !== 200).map((m) => [m.status, m.error]), [[503, "links_full"], [503, "links_full"]]);
  assert.equal(rows(env).length, STORED_LINKS);
  assert.equal(await (await req(path(made[0].url))).text(), TEXT);
  await req(path(made[0].url), { method: "DELETE", headers: { authorization: `Bearer ${made[0].delete_token}` } });
  assert.equal((await from(4)).status, 200);
});

test("other addresses under /logs/ are plain 404s, other methods 405, and a database error is a 503", async () => {
  const { env, req, make } = setup();
  for (const p of ["/logs/", "/logs/abc", `/logs/${"A".repeat(48)}`, `/logs/${"0".repeat(48)}/x`, `/logs/${"0".repeat(48)}`]) {
    const res = await req(p);
    assert.equal(res.status, 404, p);
    assert.match(res.headers.get("content-type"), /text\/plain/);
  }
  assert.equal((await req(path((await make()).url), { method: "PUT", body: "{}" })).status, 405);
  env.DB = { prepare: () => { throw new Error("D1 down"); } };
  assert.equal((await make()).status, 503);
  assert.equal((await req(`/logs/${"0".repeat(48)}`)).status, 503);
  assert.equal((await req(`/logs/${"0".repeat(48)}`, { method: "DELETE", headers: { authorization: `Bearer ${"0".repeat(48)}` } })).status, 503);
});

test("the Worker answers /logs/ before the static files", () => {
  assert.match(readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8"), /run_worker_first = \[[^\]]*"\/logs\/\*"/);
});
