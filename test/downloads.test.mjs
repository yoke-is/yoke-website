// Run: node --test test/*.test.mjs. Release download counts: the workflow posts them, D1 (real SQLite behind
// the shim, with the real migrations) stores them, and the daily email reads them without calling GitHub.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { buildDigest } from "../src/digest.js";
import { d1 } from "./d1.mjs";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const TOKEN = "t".repeat(40);
const mkEnv = () => ({ DB: d1(["0008_release_downloads.sql"]), CHANGELOG_TOKEN: TOKEN });
const send = (env, body, token = TOKEN) => worker.fetch(new Request("https://yoke.is/api/changelog/downloads", {
  method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
}), env, { waitUntil() {} });
const stored = (env) => env.DB.db.prepare("SELECT tag, pos, downloads FROM release_downloads ORDER BY pos").all().map((r) => ({ ...r }));
const asset = (name, download_count) => ({ name, download_count });
const TWO = { releases: [
  { tag: "v0.1.6", assets: [asset("Yoke.dmg", 40), asset("Yoke.app.tar.gz", 300), asset("Yoke.app.tar.gz.sig", 300), asset("Yoke.zip", 2)] },
  { tag: "v0.1.5", assets: [asset("Yoke.dmg", 13)] },
] };

test("downloads: needs the changelog token", async () => {
  const env = mkEnv();
  assert.equal((await send(env, TWO, "x".repeat(40))).status, 401);
  assert.equal((await send({ ...env, CHANGELOG_TOKEN: undefined }, TWO)).status, 503);
  assert.deepEqual(stored(env), []);
});

test("downloads: stores each release's .dmg and .zip total in GitHub's order, and a post replaces the last", async () => {
  const env = mkEnv();
  const res = await send(env, TWO);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, stored: 2 });
  assert.deepEqual(stored(env), [{ tag: "v0.1.6", pos: 0, downloads: 42 }, { tag: "v0.1.5", pos: 1, downloads: 13 }]);
  await send(env, { releases: [{ tag: "v0.1.6", assets: [asset("Yoke.dmg", 41)] }] });
  assert.deepEqual(stored(env), [{ tag: "v0.1.6", pos: 0, downloads: 41 }]);
});

for (const [what, body, status] of [
  ["an empty list", { releases: [] }, 400],
  ["no list", { downloads: [] }, 400],
  ["a negative count", { releases: [{ tag: "v0.1.6", assets: [asset("Yoke.dmg", -1)] }] }, 422],
  ["a fractional count", { releases: [{ tag: "v0.1.6", assets: [asset("Yoke.dmg", 1.5)] }] }, 422],
  ["a release without assets", { releases: [{ tag: "v0.1.6" }] }, 422],
  ["an empty tag", { releases: [{ tag: "", assets: [] }] }, 422],
  ["a tag sent twice", { releases: [{ tag: "v0.1.6", assets: [] }, { tag: "v0.1.6", assets: [] }] }, 422],
  ["an over-long tag", { releases: [{ tag: "v" + "1".repeat(100), assets: [] }] }, 422],
  ["an asset name that isn't a string", { releases: [{ tag: "v0.1.6", assets: [asset(7, 1)] }] }, 422],
  ["over 100 assets on a release", { releases: [{ tag: "v0.1.6", assets: Array.from({ length: 101 }, (_, i) => asset(`f${i}.dmg`, 1)) }] }, 422],
  ["over 100 releases", { releases: Array.from({ length: 101 }, (_, i) => ({ tag: `v0.0.${i}`, assets: [] })) }, 400],
]) {
  test(`downloads: ${what} is refused and the stored counts stay`, async () => {
    const env = mkEnv();
    await send(env, TWO);
    assert.equal((await send(env, body)).status, status);
    assert.deepEqual(stored(env).map((r) => r.downloads), [42, 13]);
  });
}

test("downloads: a body that isn't JSON is refused and the stored counts stay", async () => {
  const env = mkEnv();
  await send(env, TWO);
  const res = await worker.fetch(new Request("https://yoke.is/api/changelog/downloads", {
    method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: "{not json",
  }), env, { waitUntil() {} });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "bad_json");
  assert.deepEqual(stored(env).map((r) => r.downloads), [42, 13]);
});

test("downloads: a release with no installers stores 0", async () => {
  const env = mkEnv();
  await send(env, { releases: [{ tag: "v0.1.7", assets: [asset("Yoke.app.tar.gz", 9)] }] });
  assert.deepEqual(stored(env), [{ tag: "v0.1.7", pos: 0, downloads: 0 }]);
});

test("digest: reads the stored counts and never calls GitHub", async () => {
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); throw new Error("no network in this test"); };
  const env = mkEnv();
  await send(env, TWO);
  const { text, snapshot } = await buildDigest({ DB: env.DB });
  assert.match(text, /Release downloads \(GitHub, all time\): 55\n/);
  assert.match(text, /42\s+v0\.1\.6\n\s+13\s+v0\.1\.5/);
  assert.doesNotMatch(text, /last received/);
  assert.equal(snapshot.total, 55);
  assert.ok(!urls.some((u) => u.includes("github.com")), urls.join(", "));
});

test("digest: counts older than a day and a half say when they were received", async () => {
  const env = mkEnv();
  await send(env, TWO);
  const twoDaysOn = new Date(Date.now() + 2 * 864e5);
  assert.match((await buildDigest({ DB: env.DB }, twoDaysOn)).text, /Counts last received \d{4}-\d\d-\d\d \d\d:\d\d UTC; the workflow hasn't sent newer ones\./);
});

test("digest: no counts yet reads as unavailable", async () => {
  const { text, snapshot } = await buildDigest({ DB: mkEnv().DB });
  assert.match(text, /Release downloads: unavailable/);
  assert.equal(snapshot, null);
});
