// yoke.is/contributors, and the changelog that every count on it opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { ranked, renderContributors, span } from "../src/contributors.js";
import { d1 } from "./d1.mjs";
import { chromePath, withBrowser } from "./browser.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the contributors checks");
const TOKEN = "t".repeat(40);
const auth = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
const get = (env, path, init) => worker.fetch(new Request(`https://yoke.is${path}`, init), env, { waitUntil() {} });
const html = async (env, path) => { const r = await get(env, path); assert.equal(r.status, 200, path); return r.text(); };
const ada = { id: "gh-11", login: "ada" }, bo = { id: "gh-12", login: "bo" }, cy = { id: "gh-13", login: "cy" };
const sha = (i) => i.toString(16).padStart(40, "0");

// 72 changes a few hours apart. ada wrote 60 (more than one page of the changelog), bo 9 (3 of them with ada),
// cy only bug fixes, and 4 are nobody's.
const who = (i) => (i < 57 ? [ada] : i < 60 ? [ada, bo] : i < 66 ? [bo] : i < 68 ? [cy] : []);
async function site() {
  const env = { ASSETS: { fetch: async () => new Response("asset", { status: 404 }) }, DB: d1(["0002_releases_cache.sql", "0006_changelog_entries.sql", "0024_changelog_credits.sql"]), CHANGELOG_TOKEN: TOKEN };
  env.DB.db.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, '[]', '9999-01-01T00:00:00Z')").run();
  const entries = Array.from({ length: 72 }, (_, i) => ({
    sha: sha(i), title: `Change ${i}`, summary: "It works.", categories: ["board"],
    shippedAt: new Date(Date.parse("2026-12-20T20:00:00Z") - i * 5 * 3_600_000).toISOString(),
    changeType: i >= 66 && i < 68 ? "bug_fix" : ["feature", "enhancement", "bug_fix"][i % 3],
  }));
  const post = async (path, body) => assert.equal((await get(env, path, { method: "POST", headers: auth, body: JSON.stringify(body) })).status, 200);
  await post("/api/changelog/entries", { entries });
  await post("/api/changelog/credits", { rule: "r1", credits: entries.map((e, i) => ({ sha: e.sha, contributors: who(i) })) });
  return env;
}
const text = (s) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const unesc = (s) => s.replace(/&amp;/g, "&");

test("contributors: everyone credited, most changes first, under one line on who they are", async () => {
  const page = await html(await site(), "/contributors");
  assert.deepEqual([...page.matchAll(/<h2 (.*?)<\/h2>/g)].map((m) => m[1]), ["ada", "bo", "cy"].map((n) => `id="contributor-${n}"><a href="https://github.com/${n}">${n}</a>`));
  assert.deepEqual([...page.matchAll(/contributor-who"><h2 .*?<\/h2>(.*?)<\/div>/g)].map((m) => text(m[1])), ["60 changes shipped by ada", "9 changes shipped by bo", "2 changes shipped by cy"]);
  assert.equal(text(page.match(/<\/h1>(.*?)<ol/s)[1]), "Yoke is a free, open source project maintained by contributors with a passion for helping people build more effectively.");
  assert.match(page, /<link rel="canonical" href="https:\/\/yoke\.is\/contributors">/);
});

test("contributors: every count equals the number of entries the link on it shows", async () => {
  const env = await site(), page = await html(env, "/contributors");
  const links = [...page.matchAll(/<a href="(\/changelog\?[^"]*)">(.*?)<\/a>/g)].map((m) => [unesc(m[1]), Number(text(m[2]).match(/^[\d,]+/)[0].replace(",", ""))]);
  assert.equal(links.length, 3 + 3 + 3 + 1, "a total and three kinds each, but cy has only bug fixes");
  const seen = [];
  for (const [href, count] of links) {
    const shown = await html(env, href);
    assert.equal(Number(shown.match(/data-matching="(\d+)"/)[1]), count, href);
    let n = 0;   // and by the entries themselves, page after page
    for (let next = href; next;) {
      const p = await html(env, next);
      n += [...p.matchAll(/<li class="cl-entry"/g)].length;
      next = p.match(/class="cl-older" href="([^"]*)"/)?.[1].replace(/&amp;/g, "&");
    }
    assert.equal(n, count, href);
    seen.push(count);
  }
  assert.deepEqual(seen, [60, 20, 20, 20, 9, 3, 3, 3, 2, 2]);
});

test("contributors: a kind someone has none of is said, not linked", async () => {
  const cyHtml = (await html(await site(), "/contributors")).split('id="gh-13"')[1];
  assert.match(cyHtml, /<li><span><span class="contributor-n">0<\/span> features shipped<\/span><\/li>/);
  assert.match(cyHtml, />2<\/span> bugs fixed</);
});

const entry = (shippedAt, ...ids) => ({ shippedAt, changeType: "feature", contributors: ids });
const ann = { id: "gh-1", login: "ann" }, ben = { id: "gh-2", login: "ben" }, cat = { id: "gh-3", login: "cat" };

test("contributors: people with as many changes share a rank", () => {
  const at = "2026-12-01T20:00:00Z";
  const list = ranked({ people: [ben, ann, cat], entries: [entry(at, "gh-3"), entry(at, "gh-2"), entry(at, "gh-1", "gh-3"), entry(at)] });
  assert.deepEqual(list.map((p) => [p.rank, p.login, p.total]), [[1, "cat", 2], [2, "ann", 1], [2, "ben", 1]]);
});

test("contributors: the heatmap goes by the changelog's Pacific days, and says the same in words", () => {
  // 07:59Z on 2 December is still the 1st in California.
  const credits = { people: [ann], entries: [entry("2026-12-02T07:59:00Z", "gh-1"), entry("2026-12-02T08:01:00Z", "gh-1"), entry("2026-12-02T21:00:00Z", "gh-1"), entry("2026-12-05T21:00:00Z", "gh-1")] };
  const out = renderContributors(credits, Date.parse("2026-12-08T20:00:00Z"));
  const day = (d) => out.match(new RegExp(`<rect class="heat-(\\d)"[^>]*><title>${d}, 2026: ([^<]*)</title>`))?.slice(1);
  assert.deepEqual(["Nov 30", "Dec 1", "Dec 2", "Dec 5", "Dec 8", "Dec 9"].map(day), [undefined, ["2", "1 change"], ["4", "2 changes"], ["2", "1 change"], undefined, undefined]);
  assert.match(out, /aria-label="Changes by ann each day, Sep 20, 2026 to Dec 8, 2026: some on 3 days, at most 2 in one day\."/);
  // The squares behind them: 11 whole weeks, then this week's Sunday to Tuesday.
  assert.deepEqual([...out.matchAll(/<rect x="(\d+)" width="(\d+)" height="(\d+)" fill="url\(#heat-days\)"/g)].map((m) => m.slice(1).map(Number)), [[0, 154, 98], [154, 14, 42]]);
});

test("contributors: the heatmap covers whole weeks since the first change, 12 at least and 53 at most", () => {
  const now = Date.parse("2026-12-23T20:00:00Z"), from = (first) => { const s = span(first ? [entry(first)] : [], now); return [new Date(s.from).toISOString().slice(0, 10), s.weeks]; };
  assert.deepEqual(from("2026-12-20T20:00:00Z"), ["2026-10-04", 12]);
  assert.deepEqual(from("2026-08-05T20:00:00Z"), ["2026-08-02", 21]);
  assert.deepEqual(from("2024-01-01T20:00:00Z"), ["2025-12-21", 53]);
  assert.deepEqual(from(null), ["2026-10-04", 12]);
});

test("contributors: the shades go by quarters of the person's busiest day, a light day counting as some", () => {
  const on = (day, n) => Array.from({ length: n }, () => entry(`2026-12-0${day}T20:00:00Z`, "gh-1"));
  const out = renderContributors({ people: [ann], entries: [...on(1, 1), ...on(2, 3), ...on(3, 5), ...on(4, 8)] }, Date.parse("2026-12-08T20:00:00Z"));
  assert.deepEqual([...out.matchAll(/class="heat-([1-4])"/g)].map((m) => m[1]), ["1", "2", "3", "4"]);
});

test("contributors: a change dated after today counts, and isn't drawn", () => {
  const out = renderContributors({ people: [ann], entries: [entry("2026-12-12T20:00:00Z", "gh-1"), entry("2026-12-07T20:00:00Z", "gh-1")] }, Date.parse("2026-12-08T20:00:00Z"));
  assert.match(out, /2 changes shipped/);
  assert.equal([...out.matchAll(/class="heat-[1-4]"/g)].length, 1);
  assert.match(out, /some on 1 day, at most 1 in one day/);
});

test("contributors: one of a kind is singular, and a name is escaped wherever it is shown", () => {
  const out = renderContributors({ people: [{ id: "gh-1", login: '"><b>x' }], entries: [entry("2026-12-01T20:00:00Z", "gh-1")] }, Date.parse("2026-12-08T20:00:00Z"));
  assert.match(out, />1<\/span> feature shipped</);
  assert.doesNotMatch(out, /<b>x/);
});

test("contributors: a day older than the heatmap still counts, and isn't drawn", () => {
  const out = renderContributors({ people: [ann], entries: [entry("2024-01-01T20:00:00Z", "gh-1")] }, Date.parse("2026-12-23T20:00:00Z"));
  assert.match(out, /1 change shipped/);
  assert.match(out, /Changes by ann each day[^"]*: none\."/);
  assert.doesNotMatch(out, /heat-[1-4]|NaN/);
});

test("contributors: no credits yet, a failed read, other methods and the address with a slash", async () => {
  const env = { DB: d1(["0006_changelog_entries.sql", "0024_changelog_credits.sql"]) };
  assert.match(await html(env, "/contributors"), /Nobody is credited in the changelog yet\./);
  const down = await get({ DB: d1(["0006_changelog_entries.sql"]) }, "/contributors");
  assert.equal(down.status, 503);
  assert.equal(down.headers.get("cache-control"), "no-store");
  assert.equal((await get(env, "/contributors", { method: "POST" })).status, 405);
  const slash = await get(env, "/contributors/");
  assert.deepEqual([slash.status, slash.headers.get("location")], [301, "https://yoke.is/contributors"]);
  const ok = await get(env, "/contributors");
  assert.match(ok.headers.get("cache-control"), /no-transform/);
  assert.match(ok.headers.get("content-security-policy"), /default-src 'self'/);
});

const until = async ({ evaluate, sleep }, expr) => { for (let n = 0; n < 200; n++) { if (await evaluate(expr).catch(() => false)) return; await sleep(30); } throw new Error(`never: ${expr}`); };
const serve = (env) => (request) => (/^\/(changelog|contributors)$/.test(new URL(request.url).pathname) ? worker.fetch(request, env, { waitUntil() {} }) : new Response(null, { status: 404 }));

test("contributors in a browser: nothing is wider than a phone, and the heatmaps are drawn", { skip: !chromePath, timeout: 60000 }, async () => {
  const env = await site();
  // A year of changes makes the widest heatmap, and a name GitHub allows can be 39 characters.
  env.DB.db.exec("UPDATE changelog_entries SET shipped_at = '2025-01-01T20:00:00.000Z' WHERE sha = '" + sha(0) + "'; UPDATE changelog_contributors SET login = 'a-login-of-thirty-nine-characters-abcdef' WHERE id = 'gh-12'");
  await withBrowser(async (b) => {
    for (const width of [320, 390, 700, 901, 1024, 1200, 1201, 1280]) {
      await b.send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: width < 500 });
      await b.send("Page.navigate", { url: `${b.origin}/contributors` });
      await until(b, `document.readyState === 'complete' && document.querySelectorAll('.contributor').length === 3`);
      const r = await b.evaluate(`({ over: [...document.querySelectorAll('main *')].filter((e) => !e.closest('.visually-hidden') && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).map((e) => e.className?.baseVal ?? e.className),
        name: Math.min(...[...document.querySelectorAll('.contributor-who')].map((e) => e.getBoundingClientRect().width)), gap: getComputedStyle(document.querySelector('.contributor-who h2')).paddingBottom,
        maps: [...document.querySelectorAll('.heatmap')].map((s) => Math.round(s.getBoundingClientRect().width)), fill: getComputedStyle(document.querySelector('.heat-4')).fill, empty: getComputedStyle(document.querySelector('#heat-days .heat-0')).fill,
        rows: [...document.querySelectorAll('.contributor-counts')].map((ul) => new Set([...ul.querySelectorAll('li > *')].map((e) => getComputedStyle(e).paddingTop)).size) })`);
      assert.deepEqual(r.over, [], `${width}px`);
      assert.ok(r.maps.every((w) => w > 200), `${width}px: ${r.maps}`);
      assert.ok(r.name >= 220, `${width}px: the names have ${r.name}px`);
      assert.equal(r.gap, "0px");
      assert.equal(r.empty, "rgb(239, 237, 231)", "the empty days' square is on the page");
      assert.deepEqual(r.rows, [1, 1, 1], "a zero lines up with the counts beside it");
      assert.equal(r.fill, "rgb(107, 71, 0)");
    }
  }, serve(env));
});

test("contributors: the Worker serves the address, with no static page in front of it", () => {
  assert.match(readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8"), /run_worker_first = \[[^\]]*"\/contributors", "\/contributors\/"/);
  assert.equal(existsSync(new URL("../public/contributors.html", import.meta.url)), false);
});
