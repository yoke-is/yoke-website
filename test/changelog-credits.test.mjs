// Who shipped each changelog entry: stored by the app repo's CI, public at /changelog/contributors.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { d1 } from "./d1.mjs";

const TOKEN = "t".repeat(40);
const auth = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
const mkEnv = () => ({ ASSETS: { fetch: async () => new Response("asset") }, DB: d1(["0006_changelog_entries.sql", "0024_changelog_credits.sql"]), CHANGELOG_TOKEN: TOKEN });
const call = (env, path, init = {}) => worker.fetch(new Request(`https://yoke.is${path}`, init), env, { waitUntil() {} });
const send = (env, body, headers = auth) => call(env, "/api/changelog/credits", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
const stale = async (env, rule) => (await (await call(env, `/api/changelog/credits?rule=${rule}`, { headers: auth })).json()).entries.map((e) => e.sha);
const shown = async (env) => (await call(env, "/changelog/contributors.json")).json();
const sha = (c) => c.repeat(40);
const ada = { id: "gh-11", login: "ada" }, bo = { id: "gh-12", login: "bo" };
async function withEntries(...letters) {
  const env = mkEnv();
  const entries = letters.map((c, i) => ({ sha: sha(c), shippedAt: `2026-12-1${i}T00:00:00Z`, title: `Change ${c}`, summary: "It works.", changeType: "feature" }));
  assert.equal((await call(env, "/api/changelog/entries", { method: "POST", headers: auth, body: JSON.stringify({ entries, skipped: [{ sha: sha("f") }] }) })).status, 200);
  return env;
}

test("credits: need the changelog token", async () => {
  const env = await withEntries("a");
  assert.equal((await send(env, { rule: "r1", credits: [] }, {})).status, 401);
  assert.equal((await call(env, "/api/changelog/credits?rule=r1")).status, 401);
  assert.equal((await send({ ...env, CHANGELOG_TOKEN: undefined }, { rule: "r1", credits: [] })).status, 503);
});

test("contributors.json: every entry has its contributor ids or says unknown, before and after it is credited", async () => {
  const env = await withEntries("a", "b", "c");
  await send(env, { rule: "r1", credits: [{ sha: sha("a"), contributors: [ada, bo] }, { sha: sha("b"), contributors: [] }] });
  assert.deepEqual(await shown(env), {
    contributors: [ada, bo],
    entries: [
      { sha: sha("c"), slug: "ccccccc-change-c", contributors: "unknown" },
      { sha: sha("b"), slug: "bbbbbbb-change-b", contributors: "unknown" },
      { sha: sha("a"), slug: "aaaaaaa-change-a", contributors: ["gh-11", "gh-12"] },
    ],
  });
});

test("credits: a repeat adds nothing, a new rule corrects, and only entries under another rule are asked for", async () => {
  const env = await withEntries("a", "b");
  assert.deepEqual(await stale(env, "r1"), [sha("a"), sha("b")], "skipped commits are not entries");
  await send(env, { rule: "r1", credits: [{ sha: sha("a"), contributors: [ada] }] });
  await send(env, { rule: "r1", credits: [{ sha: sha("a"), contributors: [ada] }] });
  assert.deepEqual(await stale(env, "r1"), [sha("b")]);
  assert.deepEqual(await stale(env, "r2"), [sha("a"), sha("b")]);
  await send(env, { rule: "r2", credits: [{ sha: sha("a"), contributors: [bo] }] });
  const out = await shown(env);
  assert.equal(out.entries.length, 2);
  assert.deepEqual(out.entries[1].contributors, ["gh-12"]);
  assert.deepEqual(out.contributors, [bo], "someone credited with nothing is not listed");
});

test("credits: an entry is asked for with its PR number, or null when it had none", async () => {
  const env = await withEntries("a");
  env.DB.db.prepare("INSERT INTO changelog_entries (sha, slug, pr, shipped_at, title, summary, change_type, created_at) VALUES (?, 's', 88, '2026-12-01T00:00:00Z', 't', 's', 'feature', 'x')").run(sha("b"));
  const body = await (await call(env, "/api/changelog/credits?rule=r1", { headers: auth })).json();
  assert.deepEqual(body, { ok: true, entries: [{ sha: sha("a"), pr: null }, { sha: sha("b"), pr: 88 }] });
});

test("credits: a renamed account keeps its id and shows its new name", async () => {
  const env = await withEntries("a", "b");
  await send(env, { rule: "r1", credits: [{ sha: sha("a"), contributors: [ada] }] });
  await send(env, { rule: "r1", credits: [{ sha: sha("b"), contributors: [{ ...ada, login: "ada_new" }] }] });
  assert.deepEqual((await shown(env)).contributors, [{ id: "gh-11", login: "ada_new" }]);
});

test("credits: anything but a GitHub account number and name is refused, and nothing in that post is stored", async () => {
  const env = await withEntries("a", "b");
  const good = { sha: sha("a"), contributors: [ada] };
  for (const bad of [
    { sha: sha("b"), contributors: [{ id: "ada@example.com", login: "ada" }] },
    { sha: sha("b"), contributors: [{ id: "gh-11", login: "ada@example.com" }] },
    { sha: sha("b"), contributors: [{ id: "gh-11" }] },
    { sha: sha("b"), contributors: "unknown" },
    { sha: sha("b") },
    { sha: "nope", contributors: [] },
    null,
  ]) assert.equal((await send(env, { rule: "r1", credits: [good, bad] })).status, 422, JSON.stringify(bad));
  assert.deepEqual((await (await send(env, { rule: "r1", credits: [good, { sha: sha("b") }, null] })).json()).rejected, [sha("b"), "credits[2]"], "it says which");
  assert.equal((await send(env, "{")).status, 400);
  assert.equal((await send(env, { credits: [good] })).status, 400, "no rule");
  assert.equal((await send(env, { rule: "r1", credits: Array(101).fill(good) })).status, 413);
  assert.equal((await call(env, "/api/changelog/credits", { headers: auth })).status, 400, "no rule");
  assert.deepEqual(await stale(env, "r1"), [sha("a"), sha("b")]);
});

test("credits: a commit with no entry is not stored", async () => {
  const env = await withEntries("a");
  const res = await (await send(env, { rule: "r1", credits: [{ sha: sha("e"), contributors: [ada] }, { sha: sha("a"), contributors: [] }] })).json();
  assert.deepEqual(res, { ok: true, stored: 1 });
  assert.deepEqual((await shown(env)).contributors, []);
});

test("contributors.json: public and read-only; a failed read is an error, not an empty list", async () => {
  const env = await withEntries("a");
  assert.match((await call(env, "/changelog/contributors.json")).headers.get("cache-control"), /^public/);
  assert.equal((await call(env, "/changelog/contributors.json", { method: "POST" })).status, 405);
  const down = await call({ ...env, DB: d1(["0006_changelog_entries.sql"]) }, "/changelog/contributors.json");
  assert.equal(down.status, 503, "the migration isn't applied");
  assert.equal(down.headers.get("cache-control"), "no-store");
});

test("contributors.json: one database read serves every request for a while, whatever its query string", async () => {
  const env = await withEntries("a");
  let reads = 0;
  const counted = { ...env, DB: { prepare: (sql) => { reads++; return env.DB.prepare(sql); } } };
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => store.get(k)?.clone(), put: async (k, r) => { store.set(k, r); } } };
  try {
    const down = await call({ ...env, DB: d1(["0006_changelog_entries.sql"]) }, "/changelog/contributors.json");
    assert.equal(down.status, 503);
    assert.equal(store.size, 0, "a failure isn't kept");
    const first = await (await call(counted, "/changelog/contributors.json")).json();
    const once = reads;
    assert.ok(once > 0);
    for (const q of ["", "?x=1", "?x=2"]) assert.deepEqual(await (await call(counted, `/changelog/contributors.json${q}`)).json(), first);
    assert.equal(reads, once);
    globalThis.caches.default.match = async () => { throw new Error("cache down"); };
    assert.equal((await call(counted, "/changelog/contributors.json")).status, 200, "without the cache it still answers");
  } finally { delete globalThis.caches; }
});

// Ada shipped a, b and c (c with Bo), Bo also e, and nobody is known for d. Only c is a bug fix.
async function creditedPage() {
  const env = { ...mkEnv(), DB: d1(["0002_releases_cache.sql", "0006_changelog_entries.sql", "0024_changelog_credits.sql"]) };
  env.DB.db.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, '[]', '9999-01-01T00:00:00Z')").run();
  const hoursAgo = { a: 1, b: 72, c: 2, d: 3, e: 4 };
  const entries = Object.entries(hoursAgo).map(([c, h]) => ({ sha: sha(c), shippedAt: new Date(Date.now() - h * 3_600_000).toISOString(), title: `Change ${c}`, summary: "It works.", changeType: c === "c" ? "bug_fix" : "feature", categories: ["board"] }));
  assert.equal((await call(env, "/api/changelog/entries", { method: "POST", headers: auth, body: JSON.stringify({ entries }) })).status, 200);
  const credits = [["a", [ada]], ["b", [ada]], ["c", [ada, bo]], ["d", []], ["e", [bo]]].map(([c, contributors]) => ({ sha: sha(c), contributors }));
  assert.equal((await send(env, { rule: "r1", credits })).status, 200);
  return env;
}
const titles = (html) => [...html.matchAll(/<summary aria-label="[^"]*">(.*?)<span /g)].map((m) => m[1]).filter((t) => t.startsWith("Change")).sort();
const totalOf = (html) => html.match(/Total changes<\/span><span class="cl-stat-n">([\d,]+)</)[1];
const countsOf = (html, type) => JSON.parse(html.match(new RegExp(`data-only-type="${type}"[^>]*data-counts="([^"]*)"`))[1].replaceAll("&quot;", '"'));
const get = async (env, query = "") => (await call(env, `/changelog${query}`)).text();

test("changelog: a contributor's address shows only their entries, and totals that count the same ones", async () => {
  const env = await creditedPage();
  const all = await get(env);
  assert.deepEqual(titles(all), ["Change a", "Change b", "Change c", "Change d", "Change e"]);
  assert.equal(totalOf(all), "5");
  assert.match(all, /Contributor: <select[^>]*><option value="">All<\/option><option value="gh-11">ada<\/option><option value="gh-12">bo<\/option><\/select>/, "most entries first, none chosen");
  assert.ok(all.indexOf("Contributor:") < all.indexOf("Total changes"), "above the totals");

  const adas = await get(env, "?contributor=gh-11");
  assert.deepEqual(titles(adas), ["Change a", "Change b", "Change c"]);
  assert.equal(totalOf(adas), "3");
  assert.deepEqual(countsOf(adas, "feature"), { day: 1, week: 2, month: 2, year: 2 });
  assert.deepEqual(countsOf(adas, "bug_fix"), { day: 1, week: 1, month: 1, year: 1 });
  assert.match(adas, /<option value="gh-11" selected>ada<\/option>/);

  const bos = await get(env, "?contributor=gh-12");
  assert.deepEqual(titles(bos), ["Change c", "Change e"], "a change two people shipped is under each");
  assert.equal(totalOf(bos), "2");
});

test("changelog: a contributor narrows with the other filters, and a person nobody is credited as is ignored, like an unknown type", async () => {
  const env = await creditedPage();
  const fixes = await get(env, "?type=bug_fix&contributor=gh-11");
  assert.deepEqual(titles(fixes), ["Change c"]);
  assert.equal(totalOf(fixes), "3", "the totals are the person's, whatever the type");
  for (const q of ["?contributor=gh-99", "?contributor=ada"]) {
    const html = await get(env, q);
    assert.equal(titles(html).length, 5, q);
    assert.doesNotMatch(html, / selected/, q);
  }
  const item = await get(env, "?item=ddddddd-change-d&contributor=gh-11");
  assert.equal(titles(item).length, 5, "a link to one change shows its page unfiltered");
  assert.equal(totalOf(item), "5");
});

test("changelog: with no credits to read, the page has no contributor filter, and a contributor's address fails rather than show everyone's changes", async () => {
  const env = await creditedPage();
  env.DB.db.exec("DROP TABLE changelog_credits");
  const html = await get(env);
  assert.equal(titles(html).length, 5);
  assert.doesNotMatch(html, /Contributor:/);
  const res = await call(env, "/changelog?contributor=gh-11");
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("changelog: older pages keep the contributor", async () => {
  const env = await creditedPage();
  const more = Array.from({ length: 60 }, (_, i) => ({ sha: (i + 1).toString(16).padStart(40, "0"), shippedAt: "2026-12-01T00:00:00Z", title: `Older ${i}`, summary: "It works.", changeType: "feature" }));
  await call(env, "/api/changelog/entries", { method: "POST", headers: auth, body: JSON.stringify({ entries: more }) });
  await send(env, { rule: "r1", credits: more.map((e) => ({ sha: e.sha, contributors: [bo] })) });
  assert.match(await get(env, "?contributor=gh-12"), /class="cl-older" href="\/changelog\?contributor=gh-12&amp;page=2"/);
});
