// Run: node --test test/logs.test.mjs. Secret log links against real SQLite with the real migration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { format } from "node:util";
import worker from "../src/worker.js";
import { LIVE_LINKS, MAX_LOG, STORED_LINKS, WARN_LINKS, purgeLogs, warnLogs } from "../src/logs.js";
import { d1 } from "./d1.mjs";
import { sha256Hex } from "../src/worker.js";

const TEXT = "Yoke 9.9.9\nmacos\n\nyoke: planted-line-é one\n";
const DAY = 86400e3;

const ISSUER = "https://clerk.yoke.is", ADMIN = "a".repeat(48);
const bearer = (token) => ({ authorization: `Bearer ${token}` });
// `Bearer <name>` signs in user_<name>. `banned`: accounts the relay refuses once it reads the profile, as it
// does. `meanwhile` runs during that read. `asked` keeps each check: the name, and whether it read the profile.
function setup({ limit = () => true, salt = "salt", on = "on", banned = [], meanwhile = async () => {} } = {}) {
  const keys = [], asked = [];
  const IDENTITY = { async whoami(token, { profile = false } = {}) {
    asked.push([token, profile]);
    if (token === "down") return { ok: false, error: "unavailable" };
    if (token === "signedout") return { ok: false, error: "signed_out" };
    if (profile) await meanwhile();
    if (profile && banned.includes(token)) return { ok: false, error: "signed_out" };
    return { ok: true, signed: { issuer: token === "dev" ? "https://dev.clerk.accounts.dev" : ISSUER, user: `user_${token}` } };
  } };
  const env = { DB: d1(["0018_logs.sql", "0025_logs_owner.sql", "0026_log_upload_cancellations.sql"]), IP_SALT: salt, LOG_LINKS: on, IDENTITY, TRUSTED_ISSUERS: ISSUER, ADMIN_TOKEN: ADMIN,
    TICKETS_RL: { limit: async ({ key }) => { keys.push(key); return { success: limit(key) }; } } };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const req = (path, { method = "GET", body, headers = {} } = {}) => worker.fetch(new Request(`https://yoke.is${path}`, {
    method, headers: { "cf-connecting-ip": "203.0.113.9", ...(body !== undefined && { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  }), env, ctx);
  const make = async (text = TEXT, headers) => {
    const res = await req("/api/logs", { method: "POST", body: { text }, headers: { ...bearer("ann"), ...headers } });
    return { status: res.status, ...(await res.json()) };
  };
  const by = (name, text) => make(text, bearer(name));
  const admin = async (method = "GET", body, token = ADMIN) => {
    const res = await req("/api/admin/logs", { method, body, headers: bearer(token) });
    return { status: res.status, ...(await res.json()) };
  };
  return { env, req, make, by, admin, keys, asked, ctx, pending };
}
/** Store `n` live links, each of its own account, or all of `user`. */
const fill = (env, n, user = null) => env.DB.db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
  INSERT INTO logs (id, delete_hash, iv, text, ip_hash, created_at, expires_at, issuer, user_id)
  SELECT 'row' || i, 'd', 'iv', 'text', '', '2026-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z', ?2, coalesce(?3, 'user_other' || i) FROM n`).run(n, ISSUER, user);
const path = (url) => new URL(url).pathname;
const rows = (env) => env.DB.db.prepare("SELECT * FROM logs").all();

test("a Mac that lost the upload answer deletes the stored row using its saved capability alone", async () => {
  const { env, req, make } = setup();
  const other = await make("keep this");
  const token = "c".repeat(48);
  const delete_hash = await sha256Hex(`yoke-logs-delete:${token}`);
  // The response is discarded after the real handler and SQLite stored the upload.
  const lost = await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash }, headers: bearer("ann") });
  assert.equal(lost.status, 200);
  assert.equal(rows(env).length, 2);
  assert.equal(rows(env).filter((r) => r.delete_hash === delete_hash).length, 1);
  const del = (saved) => req("/api/log-uploads", { method: "DELETE", headers: bearer(saved) });
  assert.equal((await del("d".repeat(48))).status, 200);
  assert.equal(rows(env).length, 2, "an unrelated capability deletes nothing");
  assert.equal((await del(token)).status, 200);
  assert.equal(rows(env).length, 1, "the lost upload's row is gone");
  assert.equal(await (await req(path(other.url))).text(), "keep this");
  assert.equal((await del(token)).status, 200, "safe to repeat after losing the delete answer too");
  assert.equal((await req("/api/log-uploads", { method: "DELETE" })).status, 404);
});

test("invalid client delete hashes are refused, and deletion still works while new links are off", async () => {
  const { env, req } = setup();
  assert.equal((await req("/api/log-uploads", { method: "POST", body: { text: TEXT }, headers: bearer("ann") })).status, 400);
  for (const delete_hash of [null, 7, "x".repeat(64), "a".repeat(63), "A".repeat(64)]) {
    assert.equal((await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash }, headers: bearer("ann") })).status, 400);
  }
  assert.equal(rows(env).length, 0);
  const token = "e".repeat(48);
  await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash: await sha256Hex(`yoke-logs-delete:${token}`) }, headers: bearer("ann") });
  assert.equal(rows(env).length, 1);
  env.LOG_LINKS = "off";
  assert.equal((await req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${token}` } })).status, 200);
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
  const late = await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash }, headers: bearer("ann") });
  assert.deepEqual([late.status, await late.json()], [409, { ok: false, error: "upload_cancelled" }]);
  assert.equal(rows(env).length, 0);
  assert.equal((await del()).status, 200);
  await purgeLogs(env, Date.now() + 8 * DAY);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM log_upload_cancellations").get().n, 0);
});

test("a recoverable upload needs the same sign-in as any link, and counts for the account that made it", async () => {
  const { env, req, make, admin } = setup();
  const up = (headers, delete_hash) => req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash }, headers });
  const hashOf = (token) => sha256Hex(`yoke-logs-delete:${token}`);
  const out = await up({}, await hashOf("1".repeat(48)));
  assert.deepEqual([out.status, (await out.json()).error], [401, "sign_in_required"]);
  assert.equal(rows(env).length, 0);
  const made = await (await up(bearer("ann"), await hashOf("1".repeat(48)))).json();
  assert.equal(made.delete_token, undefined, "the Mac already has it");
  assert.deepEqual(rows(env).map((r) => [r.issuer, r.user_id]), [[ISSUER, "user_ann"]]);
  for (let i = 1; i < LIVE_LINKS; i++) assert.equal((await make()).status, 200);
  assert.equal((await (await up(bearer("ann"), await hashOf("2".repeat(48)))).json()).error, "too_many_links");
  // Deleted already: that is the answer, whatever else would refuse it.
  assert.equal((await req("/api/log-uploads", { method: "DELETE", headers: bearer("3".repeat(48)) })).status, 200);
  assert.equal((await up(bearer("ann"), await hashOf("3".repeat(48)))).status, 409);
  assert.equal((await admin("DELETE", { issuer: ISSUER, user: "user_ann" })).removed, LIVE_LINKS);
});

test("a delete that lands while the upload is being checked still wins", async () => {
  const token = "4".repeat(48);
  const late = setup({ meanwhile: async () => {
    assert.equal((await late.req("/api/log-uploads", { method: "DELETE", headers: bearer(token) })).status, 200);
  } });
  const res = await late.req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash: await sha256Hex(`yoke-logs-delete:${token}`) }, headers: bearer("ann") });
  assert.deepEqual([res.status, (await res.json()).error], [409, "upload_cancelled"]);
  assert.equal(rows(late.env).length, 0);
});

test("cancellation receipts are bounded and a full store never falsely confirms deletion", async () => {
  const limited = setup({ limit: () => false });
  assert.equal((await limited.req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${"a".repeat(48)}` } })).status, 429);
  assert.equal(limited.env.DB.db.prepare("SELECT count(*) AS n FROM log_upload_cancellations").get().n, 0);
  const { env, req } = setup();
  env.DB.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${STORED_LINKS})
    INSERT INTO log_upload_cancellations SELECT 'hash' || i, '2999-01-01T00:00:00.000Z' FROM n`);
  const res = await req("/api/log-uploads", { method: "DELETE", headers: { authorization: `Bearer ${"a".repeat(48)}` } });
  assert.equal(res.status, 503);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM log_upload_cancellations").get().n, STORED_LINKS);
  // The text already stored goes all the same.
  const token = "b".repeat(48);
  assert.equal((await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash: await sha256Hex(`yoke-logs-delete:${token}`) }, headers: bearer("ann") })).status, 200);
  assert.equal(rows(env).length, 1);
  assert.equal((await req("/api/log-uploads", { method: "DELETE", headers: bearer(token) })).status, 503);
  assert.equal(rows(env).length, 0);
  assert.equal((await req("/api/log-uploads")).headers.get("allow"), "POST, DELETE");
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

test("new links are off unless LOG_LINKS is exactly on: nothing is asked or stored, and links already made still open and delete", async () => {
  const { env, req, make, keys, asked } = setup();
  const made = await make();
  const before = [keys.length, asked.length];
  for (const off of [undefined, "", "off", "true", "ON", "on "]) {
    env.LOG_LINKS = off;
    const { status, error } = await make();
    assert.deepEqual([status, error], [503, "not_available_yet"], String(off));
  }
  assert.deepEqual([keys.length, asked.length, rows(env).length], [...before, 1]);
  assert.equal(await (await req(path(made.url))).text(), TEXT);
  assert.equal((await req(path(made.url), { method: "DELETE", headers: bearer(made.delete_token) })).status, 200);
  assert.equal((await req(path(made.url))).status, 404);
});

test("only a signed-in account makes a link, and the row says whose it is and nothing of the address", async () => {
  const { env, req, make, by, asked } = setup({ banned: ["ban"] });
  const signedOut = await req("/api/logs", { method: "POST", body: { text: TEXT } });
  assert.deepEqual([signedOut.status, await signedOut.json()], [401, { ok: false, error: "sign_in_required" }]);
  for (const [name, ...want] of [["signedout", 401, "sign_in_required"], ["dev", 401, "sign_in_required"], ["ban", 403, "account_not_allowed"]]) {
    const { status, error } = await by(name);
    assert.deepEqual([status, error], want, name);
  }
  assert.equal((await by("down")).status, 503);
  assert.equal(rows(env).length, 0);
  asked.length = 0;
  assert.equal((await make()).status, 200);
  assert.deepEqual(asked, [["ann", false], ["ann", true]]);
  const [row] = rows(env);
  assert.deepEqual([row.issuer, row.user_id, row.ip_hash], [ISSUER, "user_ann", ""]);
  delete env.IDENTITY;
  assert.equal((await make()).status, 503);
});

test("Clerk is asked for the profile only once everything else allows the link", async () => {
  const { asked, make, env } = setup();
  const profiles = () => asked.filter(([, profile]) => profile).length;
  assert.equal((await make(" ")).status, 400);
  assert.equal((await make("x".repeat(MAX_LOG + 1))).status, 413);
  assert.equal(profiles(), 0);
  for (let i = 0; i < LIVE_LINKS; i++) await make();
  assert.equal(profiles(), LIVE_LINKS);
  assert.equal((await make()).error, "too_many_links");
  fill(env, STORED_LINKS - LIVE_LINKS);
  assert.equal((await make(TEXT, bearer("bob"))).error, "links_full");
  assert.equal(profiles(), LIVE_LINKS);
});

test("an account is its issuer and user id together, and hears of its own limit before the site's", async () => {
  const { env, make } = setup();
  fill(env, LIVE_LINKS, "user_ann");
  env.DB.db.exec("UPDATE logs SET issuer = 'https://clerk.example.com'");
  assert.equal((await make()).status, 200);
  env.DB.db.prepare("UPDATE logs SET issuer = ?").run(ISSUER);
  assert.equal((await make()).error, "too_many_links");
  env.DB.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${STORED_LINKS})
    INSERT INTO logs (id, delete_hash, iv, text, ip_hash, created_at, expires_at) SELECT 'more' || i, 'd', 'iv', 't', '', '2026-01-01', '2999-01-01' FROM n`);
  assert.equal((await make()).error, "too_many_links");
});

test("a limit reached while the profile is read still holds", async () => {
  for (const [n, user, error] of [[LIVE_LINKS, "user_ann", "too_many_links"], [STORED_LINKS, undefined, "links_full"]]) {
    const made = setup({ meanwhile: async () => fill(made.env, n, user) });
    assert.equal((await made.make()).error, error);
    assert.equal(rows(made.env).length, n);
  }
});

test("what is stored holds neither the text nor a token", async () => {
  const { env, make } = setup();
  const made = await make();
  const stored = JSON.stringify(rows(env));
  for (const s of ["planted-line", btoa("planted-line"), made.url.split("/").pop(), made.delete_token, "203.0.113.9"]) {
    assert.ok(!stored.includes(s), s);
  }
});

test("the row's id is not the key that opens its text", async () => {
  const { env, make } = setup();
  await make();
  const [{ id, iv, text }] = rows(env);
  assert.match(id, /^[0-9a-f]{64}$/);
  const key = await crypto.subtle.importKey("raw", Buffer.from(id, "hex"), "AES-GCM", false, ["decrypt"]);
  const opened = crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64") }, key, Buffer.from(text, "base64"));
  await assert.rejects(opened, { name: "OperationError" });
});

test("what is logged holds neither a token nor the text, whether a request works, is refused or fails", async (t) => {
  const { env, req, make, admin } = setup();
  const logged = [];
  // Bytes print as numbers, so each line is kept as printed and again with any bytes read as text.
  const readable = (_, value) => value instanceof ArrayBuffer || ArrayBuffer.isView(value) ? Buffer.from(value).toString() : value;
  for (const level of ["debug", "log", "info", "warn", "error"]) t.mock.method(console, level, (...args) => logged.push(`${format(...args)} ${JSON.stringify(args, readable)}`));
  const signIn = bearer("signin_secret");
  const [made, reported] = [await make(TEXT, signIn), await make(TEXT, signIn)];
  // The delete token of a recoverable upload is made on the Mac, which sends only its hash until it deletes.
  const saved = "c".repeat(48);
  const delete_hash = await sha256Hex(`yoke-logs-delete:${saved}`);
  const all = async () => [
    (await make(TEXT, signIn)).status,
    (await req("/api/log-uploads", { method: "POST", body: { text: TEXT, delete_hash }, headers: signIn })).status,
    (await req("/api/log-uploads", { method: "DELETE", headers: bearer(saved) })).status,
    (await req(path(made.url))).status,
    (await admin("POST", { url: made.url })).status,
    (await req(path(made.url), { method: "DELETE", headers: bearer(made.delete_token) })).status,
    (await admin("DELETE", { url: reported.url })).status,
  ];
  assert.deepEqual(await all(), Array(7).fill(200));
  // The upload was cancelled and both links are gone.
  assert.deepEqual(await all(), [200, 409, 200, 404, 404, 404, 404]);
  const before = logged.length;
  env.DB = { prepare: () => { throw new Error("D1 down"); } };
  assert.deepEqual(await all(), Array(7).fill(503));
  assert.deepEqual(logged.slice(before).map((line) => line.includes("D1 down")), Array(7).fill(true));
  // Some of these tokens are never sent back, so any run of hex as long as a token counts.
  for (const line of logged) assert.doesNotMatch(line, /[0-9a-f]{48}|planted-line|signin_secret/i);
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
  assert.equal((await req("/api/logs", { method: "POST", body: "{", headers: bearer("ann") })).status, 400);
  assert.equal((await req("/api/logs", { method: "POST", body: "null", headers: bearer("ann") })).status, 400);
  assert.equal((await req("/api/logs")).status, 405);
  assert.equal(rows(env).length, 0);
  // The largest the app sends, with every character escaped in JSON, fits.
  assert.equal((await make("x" + "\u0001".repeat(MAX_LOG - 1))).status, 200);
});

test("the rate limits are its own, by address before the sign-in and then by account", async () => {
  const byAddress = setup({ limit: (key) => !/^logs:/.test(key) });
  assert.equal((await byAddress.make()).status, 429);
  assert.equal(byAddress.asked.length, 0);
  const byAccount = setup({ limit: (key) => !/^logs-account:/.test(key) });
  assert.equal((await byAccount.make()).error, "rate_limited");
  assert.deepEqual([byAccount.asked.length, rows(byAccount.env).length], [1, 0]);
  assert.equal(byAccount.keys[1], `logs-account:${ISSUER} user_ann`);
  assert.equal((await setup({ salt: "" }).make()).status, 503);
});

test("an account keeps at most LIVE_LINKS live links, wherever it makes them", async () => {
  const { env, req, make, by } = setup();
  const all = await Promise.all(Array.from({ length: LIVE_LINKS + 3 }, (_, i) => make(TEXT, { "cf-connecting-ip": `203.0.113.${i}` })));
  assert.equal(all.filter((m) => m.status === 200).length, LIVE_LINKS);
  assert.equal(all.filter((m) => m.status === 429 && m.error === "too_many_links").length, 3);
  // Someone else at the same address has their own.
  assert.equal((await by("bob")).status, 200);
  // Deleting one makes room for another, and so does one expiring.
  const [one, two] = all.filter((m) => m.status === 200);
  await req(path(one.url), { method: "DELETE", headers: bearer(one.delete_token) });
  assert.equal((await make()).status, 200);
  assert.equal((await make()).error, "too_many_links");
  env.DB.db.prepare("UPDATE logs SET expires_at = ? WHERE rowid = (SELECT max(rowid) FROM logs WHERE user_id = 'user_ann')").run(new Date(Date.now() - 1).toISOString());
  assert.equal((await make()).status, 200);
  assert.equal((await req(path(two.url))).status, 200);
});

test("the site stores at most STORED_LINKS links in all, expired ones too until they are purged, and says so", async () => {
  const { env, req, by } = setup();
  fill(env, STORED_LINKS - 1);
  env.DB.db.exec("UPDATE logs SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = 'row1'");
  const all = await Promise.all(["ann", "bob", "cat"].map((name) => by(name)));
  const made = all.filter((m) => m.status === 200);
  assert.equal(made.length, 1);
  assert.deepEqual(all.filter((m) => m.status !== 200).map((m) => [m.status, m.error]), [[503, "links_full"], [503, "links_full"]]);
  assert.equal(rows(env).length, STORED_LINKS);
  assert.equal(await (await req(path(made[0].url))).text(), TEXT);
  assert.equal(await purgeLogs(env), 1);
  assert.equal((await by("dan")).status, 200);
});

test("an admin sees who stores links, and removes a reported one or all of an account's", async () => {
  const { env, req, by, admin } = setup();
  const [a, , b] = [await by("ann"), await by("ann"), await by("bob")];
  env.DB.db.exec("INSERT INTO logs (id, delete_hash, iv, text, ip_hash, created_at, expires_at) VALUES ('old', 'd', 'iv', 't', 'ip', '2026-01-01', '2999-01-01')");
  const seen = await admin();
  assert.deepEqual([seen.status, seen.stored, seen.room], [200, 4, STORED_LINKS]);
  assert.deepEqual(seen.accounts.map(({ issuer, user, links }) => [issuer, user, links]), [[ISSUER, "user_ann", 2], [ISSUER, "user_bob", 1], [null, null, 1]]);
  assert.ok(!JSON.stringify(seen).includes(rows(env)[0].id));
  // Asking whose a link is leaves it, however the report's text ends.
  for (const url of [...["", ".", "/", "?x=1", ")\n"].map((end) => b.url + end), `<${b.url}>`, b.url.toUpperCase()]) {
    const { status, issuer, user, expires_at } = await admin("POST", { url });
    assert.deepEqual([status, issuer, user, expires_at], [200, ISSUER, "user_bob", b.expires_at], url);
  }
  assert.equal(await (await req(path(b.url))).text(), TEXT);
  assert.deepEqual(await admin("DELETE", { url: b.url }), { status: 200, ok: true, removed: 1, issuer: ISSUER, user: "user_bob" });
  assert.equal((await req(path(b.url))).status, 404);
  assert.equal((await admin("DELETE", { url: b.url })).status, 404);
  assert.equal((await admin("POST", { url: b.url })).status, 404);
  assert.equal((await req(path(a.url))).status, 200);
  assert.equal((await admin("DELETE", { issuer: "https://dev.clerk.accounts.dev", user: "user_ann" })).status, 404);
  assert.deepEqual(await admin("DELETE", { issuer: `${ISSUER}/`, user: "user_ann" }), { status: 200, ok: true, removed: 2 });
  assert.equal((await req(path(a.url))).status, 404);
  const kept = await by("ann");
  assert.deepEqual(await admin("DELETE", { unowned: true }), { status: 200, ok: true, removed: 1 });
  assert.equal(rows(env).length, 1);
  assert.equal((await req(path(kept.url))).status, 200);
});

test("the admin route takes only the admin token, and removes nothing unless told exactly what", async () => {
  const { env, req, make, admin } = setup();
  const made = await make();
  for (const token of ["ann", "b".repeat(48), made.delete_token]) {
    assert.equal((await admin("GET", undefined, token)).status, 401);
    assert.equal((await admin("DELETE", { url: made.url }, token)).status, 401);
    assert.equal((await admin("POST", { url: made.url }, token)).status, 401);
  }
  assert.equal((await req("/api/admin/logs")).status, 401);
  for (const body of [{}, [], { url: "" }, { url: made.url.replace("yoke.is", "evil.example") }, { url: `${made.url}0` }, { url: `see ${made.url}` }, { url: 7 }, { user: "user_ann" }, { issuer: ISSUER }, { issuer: "", user: "" },
    { unowned: false }, { unowned: "true" }, { url: made.url, unowned: true }, { url: made.url, issuer: ISSUER, user: "user_ann" }, { user: "user_ann", unowned: true }]) {
    assert.equal((await admin("DELETE", body)).status, 400, JSON.stringify(body));
  }
  for (const body of [{}, { issuer: ISSUER, user: "user_ann" }, { unowned: true }]) assert.equal((await admin("POST", body)).status, 400, JSON.stringify(body));
  assert.equal((await admin("PUT", {})).status, 405);
  assert.equal(rows(env).length, 1);
  const db = env.DB;
  env.DB = { prepare: () => { throw new Error("D1 down"); } };
  for (const [method, body] of [["GET"], ["POST", { url: made.url }], ["DELETE", { url: made.url }]]) assert.equal((await admin(method, body)).status, 503, method);
  env.DB = db;
  delete env.ADMIN_TOKEN;
  assert.equal((await admin()).status, 503);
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

test("an admin sees every account, however many store links", async () => {
  const { env, admin } = setup();
  fill(env, 150);
  assert.equal((await admin()).accounts.length, 150);
});

test("the 15-minute cron mails once links take half their room, and once they fill it, in words that stay the same all day", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url) === "https://api.resend.com/emails") sent.push({ key: init.headers["idempotency-key"], ...JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: "m" }), { status: 200 });
  });
  const { env, ctx, pending } = setup();
  Object.assign(env, { RESEND_API_KEY: "re_test", SUPPORT_NOTIFY: "ops@example.com" });
  const day = new Date("2026-12-23T10:00:00Z");
  fill(env, WARN_LINKS - 1);
  assert.equal(await warnLogs(env, day), null);
  const add = (id) => env.DB.db.prepare("INSERT INTO logs (id, delete_hash, iv, text, ip_hash, created_at, expires_at) VALUES (?, 'd', 'iv', 't', '', '2026-01-01', '2999-01-01')").run(id);
  add("a");
  await warnLogs(env, day);
  add("b");
  await warnLogs(env, new Date("2026-12-23T23:45:00Z"));
  assert.deepEqual(sent[0], sent[1]);
  assert.deepEqual([sent[0].to, sent[0].key], [["ops@example.com"], "log-links-half-2026-12-23"]);
  env.DB.db.exec("DELETE FROM logs");
  fill(env, STORED_LINKS);
  await warnLogs(env, day);
  assert.equal(sent[2].key, "log-links-full-2026-12-23");
  assert.match(sent[2].text, /no one can make a new one/);
  sent.length = 0;
  await worker.scheduled({ cron: "*/15 * * * *" }, env, ctx);
  await Promise.allSettled(pending);
  assert.deepEqual(sent.map((m) => m.subject), ["Log links: storage is full"]);
});

test("a sign-in that runs out while the link is made reads as signed out, not as an account that isn't allowed", async () => {
  const { env, make } = setup();
  let checks = 0;
  const { whoami } = env.IDENTITY;
  env.IDENTITY.whoami = (token, o) => (++checks === 1 ? whoami(token, o) : { ok: false, error: "signed_out" });
  const { status, error } = await make();
  assert.deepEqual([status, error, rows(env).length], [401, "sign_in_required", 0]);
});
