// Run: node --test test/*.test.mjs   (GitHub and the D1 release store are faked)
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { loadReleases, shownDate } from "../src/releases.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// An Atom <entry> as github.com/<repo>/releases.atom serves it.
const xmlEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const release = (tag, updated, html = `<h2>What's new in ${tag}</h2><ul><li>item</li></ul>`) =>
  `<entry><id>tag:github.com,2008:Repository/1/${tag}</id><updated>${updated}</updated>` +
  `<link rel="alternate" type="text/html" href="https://github.com/yoke-is/yoke/releases/tag/${tag}"/>` +
  `<title>Yoke ${tag}</title><content type="html">${xmlEsc(html)}</content></entry>`;
// One-row D1 store: SELECT returns the row; UPDATE claims it only if fetched_at still matches; INSERT upserts.
function fakeDB(row = null) {
  const db = { row, writes: 0 };
  db.prepare = (sql) => ({
    first: async () => (/^\s*SELECT/i.test(sql) ? db.row : null),
    bind: (...args) => ({
      run: async () => {
        if (/^\s*UPDATE/i.test(sql)) {
          if (db.row?.fetched_at !== args[1]) return { meta: { changes: 0 } };
          db.row = { ...db.row, fetched_at: args[0] };
          return { meta: { changes: 1 } };
        }
        db.writes++; db.row = { json: args[0], fetched_at: args[1] };
        return { meta: { changes: 1 } };
      },
    }),
  });
  return db;
}
const fakeEnv = (row) => ({ DB: fakeDB(row) });
const bgCtx = () => { const waits = []; return { waits, waitUntil: (p) => waits.push(p) }; };
// Loads, then lets any background refresh finish.
async function load(env) {
  const c = bgCtx();
  const list = await loadReleases(env, c);
  await Promise.all(c.waits);
  return { list, waits: c.waits.length };
}
// The feed, plus the REST API's release-by-tag lookups: `published` maps a tag to its published_at
// (a tag not in it is a 404). `calls` holds the feed requests, `calls.api` the lookups.
const API = "https://api.github.com/repos/yoke-is/yoke/releases/tags/";
function fakeGitHub(list, status = 200, published = {}) {
  const calls = [];
  calls.api = [];
  const body = Array.isArray(list) ? `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">${list.join("")}</feed>` : list;
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (url.startsWith(API)) {
      calls.api.push({ url, init });
      const tag = decodeURIComponent(url.slice(API.length));
      return tag in published ? Response.json({ tag_name: tag, published_at: published[tag] }) : new Response("Not Found", { status: 404 });
    }
    calls.push({ url, init });
    return new Response(body, { status });
  };
  return calls;
}
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const storedRow = (tag, fetched_at) => ({ json: JSON.stringify([{ tag, name: `Yoke ${tag}`, date: "2026-12-12T00:00:00Z" }]), fetched_at });

test("releases: an empty store reads the feed once, newest first, skipping prereleases", async () => {
  const calls = fakeGitHub([
    release("v0.1.0", "2026-12-11T19:44:20Z"),
    release("v0.1.3", "2026-12-12T01:02:48Z"),
    release("v0.2.0-beta", "2026-12-13T00:00:00Z"),
  ]);
  const env = fakeEnv();
  const { list } = await load(env);
  assert.deepEqual(list.map((r) => [r.tag, r.name]), [["v0.1.3", "Yoke v0.1.3"], ["v0.1.0", "Yoke v0.1.0"]]);
  assert.equal(calls[0].url, "https://github.com/yoke-is/yoke/releases.atom");
  assert.ok(calls[0].init.headers["user-agent"]);
  assert.equal(env.DB.writes, 1);
  assert.equal(JSON.parse(env.DB.row.json)[0].html, undefined, "release notes aren't kept");
});

test("releases: a copy under 2 minutes old is served with no refresh", async () => {
  const calls = fakeGitHub([]);
  const { list, waits } = await load(fakeEnv(storedRow("v0.1.0", ago(1.5))));
  assert.equal(list[0].tag, "v0.1.0");
  assert.equal(waits, 0);
  assert.equal(calls.length, 0);
});

test("releases: an older copy is served at once and refreshed in the background, by one request only", async () => {
  const calls = fakeGitHub([release("v0.1.3", "2026-12-12T01:02:48Z")]);
  const env = fakeEnv(storedRow("v0.1.0", ago(3)));
  const before = env.DB.row.fetched_at;
  const c = bgCtx();
  const [a, b] = await Promise.all([loadReleases(env, c), loadReleases(env, c)]);
  assert.equal(a[0].tag, "v0.1.0", "the stored copy, not a wait for GitHub");
  assert.equal(b[0].tag, "v0.1.0");
  await Promise.all(c.waits);
  assert.equal(calls.length, 1, "the timestamp claim lets one request through");
  assert.equal(JSON.parse(env.DB.row.json)[0].tag, "v0.1.3");
  assert.ok(env.DB.row.fetched_at > before);
});

test("releases: a row from before the Atom switch (Markdown) is refetched at once", async () => {
  fakeGitHub([release("v0.1.3", "2026-12-12T01:02:48Z")]);
  const env = fakeEnv({ json: JSON.stringify([{ tag: "v0.1.0", name: "Yoke v0.1.0", date: "2026-12-11T19:44:20Z", body: "## Old" }]), fetched_at: ago(1) });
  assert.equal((await load(env)).list[0].tag, "v0.1.3");
  assert.equal(env.DB.writes, 1);
});

test("releases: a failed background refresh keeps the last good copy; a failure with nothing stored is null", async () => {
  fakeGitHub("rate limited", 429);
  const env = fakeEnv(storedRow("v0.1.0", ago(11)));
  await load(env);
  assert.equal(JSON.parse(env.DB.row.json)[0].tag, "v0.1.0");
  assert.equal((await load(fakeEnv())).list, null);
});

test("releases: a refresh keeps releases that have aged out of the feed, and updates the rest", async () => {
  fakeGitHub([release("v0.1.3", "2026-12-12T01:02:48Z"), release("v0.1.0", "2026-12-11T19:44:20Z").replace("<title>Yoke v0.1.0", "<title>Yoke v0.1.0 (renamed)")]);
  const old = [{ tag: "v0.0.9", name: "Yoke v0.0.9", date: "2026-12-01T00:00:00Z" }, { tag: "v0.1.0", name: "Yoke v0.1.0", date: "2026-12-11T19:44:20Z" }];
  const env = fakeEnv({ json: JSON.stringify(old), fetched_at: ago(11) });
  await load(env);
  const stored = JSON.parse(env.DB.row.json);
  assert.deepEqual(stored.map((r) => r.tag), ["v0.1.3", "v0.1.0", "v0.0.9"]);
  assert.equal(stored[1].name, "Yoke v0.1.0 (renamed)");
});

test("releases: a stored empty list is valid and doesn't refetch on every request", async () => {
  const calls = fakeGitHub([]);
  assert.deepEqual((await load(fakeEnv({ json: "[]", fetched_at: ago(1) }))).list, []);
  assert.equal(calls.length, 0);
});

test("release dates: each release is dated and ordered by published_at, looked up once and kept", async () => {
  const calls = fakeGitHub([
    release("v0.1.6", "2026-12-12T19:28:24Z"),
    release("v0.1.5", "2026-12-12T19:30:00Z"),   // last edited after v0.1.6, but published earlier
  ], 200, { "v0.1.6": "2026-12-12T18:48:56Z", "v0.1.5": "2026-12-12T18:37:17Z" });
  const env = fakeEnv();
  const { list } = await load(env);
  assert.deepEqual(list.map((r) => [r.tag, shownDate(r)]), [["v0.1.6", "2026-12-12T18:48:56Z"], ["v0.1.5", "2026-12-12T18:37:17Z"]]);
  assert.equal(calls.api.length, 2);
  assert.match(calls.api[0].init.headers["user-agent"], /yoke\.is/);
  env.DB.row = { ...env.DB.row, fetched_at: ago(3) };   // the next refresh keeps the dates and asks GitHub nothing more
  await load(env);
  assert.equal(calls.api.length, 2);
  assert.deepEqual(JSON.parse(env.DB.row.json).map((r) => r.published), ["2026-12-12T18:48:56Z", "2026-12-12T18:37:17Z"]);
});

test("release dates: a failed lookup falls back to the feed date and is retried an hour later", async () => {
  const calls = fakeGitHub([release("v0.1.3", "2026-12-12T01:02:48Z")], 200, {});
  const env = fakeEnv();
  assert.equal(shownDate((await load(env)).list[0]), "2026-12-12T01:02:48Z");
  assert.equal(calls.api.length, 1);
  assert.ok(JSON.parse(env.DB.row.json)[0].lookupFailedAt);
  const retry = async (failedMinutesAgo) => {
    const again = fakeGitHub([release("v0.1.3", "2026-12-12T01:02:48Z")], 200, { "v0.1.3": "2026-12-12T00:55:00Z" });
    const rows = JSON.parse(env.DB.row.json).map((r) => ({ ...r, lookupFailedAt: ago(failedMinutesAgo) }));
    env.DB.row = { json: JSON.stringify(rows), fetched_at: ago(3) };
    await load(env);
    return again;
  };
  assert.equal((await retry(30)).api.length, 0, "a failed lookup waits an hour");
  assert.equal(JSON.parse(env.DB.row.json)[0].published, undefined);
  assert.equal((await retry(61)).api.length, 1);
  const stored = JSON.parse(env.DB.row.json)[0];
  assert.equal(stored.published, "2026-12-12T00:55:00Z");
  assert.equal(stored.lookupFailedAt, undefined);
});

test("release dates: lookups go newest first, so releases that keep failing can't crowd out a new one", async () => {
  const old = ["v0.0.1", "v0.0.2", "v0.0.3", "v0.0.4", "v0.0.5"].map((tag, i) => ({ tag, name: tag, date: `2026-11-0${i + 1}T00:00:00Z` }));
  const calls = fakeGitHub([release("v0.1.6", "2026-12-12T19:28:24Z")], 200, { "v0.1.6": "2026-12-12T18:48:56Z" });
  const env = fakeEnv({ json: JSON.stringify(old), fetched_at: ago(3) });
  await load(env);
  assert.equal(calls.api.length, 5, "at most 5 lookups per refresh");
  assert.ok(calls.api.some((c) => c.url.endsWith("v0.1.6")), "the new release is among the five");
  assert.ok(!calls.api.some((c) => c.url.endsWith("v0.0.1")), "the oldest waits for a later refresh");
  const stored = JSON.parse(env.DB.row.json);
  assert.equal(stored[0].published, "2026-12-12T18:48:56Z");
  assert.deepEqual(stored.filter((r) => r.lookupFailedAt).map((r) => r.tag).sort(), ["v0.0.2", "v0.0.3", "v0.0.4", "v0.0.5"]);
});

test("release dates: a rate limit or a timeout marks the release, which keeps its feed date", async () => {
  const feed = `<?xml version="1.0"?><feed>${release("v0.1.6", "2026-12-12T19:00:00Z")}${release("v0.1.5", "2026-12-12T18:00:00Z")}</feed>`;
  let api = 0;
  globalThis.fetch = async (url) => {
    if (!String(url).startsWith(API)) return new Response(feed);
    api++;
    if (String(url).endsWith("v0.1.6")) return new Response("slow down", { status: 403 });
    throw new DOMException("The operation timed out.", "TimeoutError");
  };
  const env = fakeEnv();
  assert.equal(shownDate((await load(env)).list[0]), "2026-12-12T19:00:00Z");
  assert.equal(api, 2);
  assert.ok(JSON.parse(env.DB.row.json).every((r) => r.lookupFailedAt && !r.published));
});

for (const [what, mark] of [["an unreadable", "garbage"], ["a future", new Date(Date.now() + 864e5).toISOString()]]) {
  test(`release dates: ${what} failure mark counts as no mark`, async () => {
    const stored = [{ tag: "v0.1.3", name: "Yoke v0.1.3", date: "2026-12-12T01:02:48Z", lookupFailedAt: mark }];
    const calls = fakeGitHub([release("v0.1.3", "2026-12-12T01:02:48Z")], 200, { "v0.1.3": "2026-12-12T00:55:00Z" });
    const env = fakeEnv({ json: JSON.stringify(stored), fetched_at: ago(3) });
    await load(env);
    assert.equal(calls.api.length, 1);
    assert.equal(JSON.parse(env.DB.row.json)[0].published, "2026-12-12T00:55:00Z");
  });
}

test("release dates: a failed lookup logs GitHub's reason", async () => {
  const feed = `<?xml version="1.0"?><feed>${release("v0.1.6", "2026-12-12T19:00:00Z")}</feed>`;
  globalThis.fetch = async (url) => (String(url).startsWith(API)
    ? new Response(JSON.stringify({ message: "API rate limit exceeded for 104.28.0.1." }), { status: 403, headers: { "x-ratelimit-limit": "60", "x-ratelimit-remaining": "0" } })
    : new Response(feed));
  const logged = [];
  const realError = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try { await load(fakeEnv()); } finally { console.error = realError; }
  assert.ok(logged.some((l) => /published_at for v0\.1\.6: GitHub release: HTTP 403 \(API rate limit exceeded.*0 of 60 API calls left\)/.test(l)), logged.join("\n"));
});
