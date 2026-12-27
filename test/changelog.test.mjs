// Run: node --test test/*.test.mjs. Entries run against real SQLite (node:sqlite) with the real
// migrations, behind a small D1-shaped shim; GitHub (the releases feed) is faked.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { d1 } from "./d1.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { loadNews, renderPage, slugFor, stats, timeline, validEntry, viewOf } from "../src/changelog.js";
import { CATEGORIES } from "../src/changelog-taxonomy.js";
import { AREA_PICTURES, PICTURES, pictureFor } from "../src/changelog-pictures.js";
import { changesOf, releaseItemOf } from "../src/release-changes.js";
import { picturedItems } from "../src/release-visuals.js";
// An Atom <entry> as github.com/<repo>/releases.atom serves it.
const release = (tag, updated) => `<entry><id>tag:github.com,2008:Repository/1/${tag}</id><updated>${updated}</updated><title>Yoke ${tag}</title></entry>`;

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const TOKEN = "t".repeat(40);
const ctx = { waitUntil() {} };
const mkEnv = () => ({ ASSETS: { fetch: async () => new Response("asset") }, DB: d1(), CHANGELOG_TOKEN: TOKEN });
const call = (env, path, init = {}) => worker.fetch(new Request(`https://yoke.is${path}`, init), env, ctx);
const post = (env, body, token = TOKEN) => call(env, "/api/changelog/entries", {
  method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
});
const sha = (c) => c.repeat(40);
const entry = (o = {}) => ({
  sha: sha("a"), pr: 88, shippedAt: "2026-12-12T18:40:00Z", title: "Pick an agent from your chats",
  summary: "Adding an agent is now one click.", bullets: ["No chat IDs to paste"], changeType: "feature", categories: ["agents"], ...o,
});
// The releases feed with these releases, each published at the given time.
function releasesFeed(pubs = {}) {
  const feed = `<?xml version="1.0"?><feed>${Object.keys(pubs).map((t) => release(t, "2026-12-12T23:00:00Z")).join("")}</feed>`;
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.includes("/releases/tags/")) return Response.json({ published_at: pubs[decodeURIComponent(url.split("/").pop())] });
    return new Response(feed);
  };
}

// ---- Ingest ---------------------------------------------------------------------------------------------

test("ingest: needs the changelog token, and is off without one", async () => {
  const env = mkEnv();
  assert.equal((await post(env, { entries: [entry()] }, "x".repeat(40))).status, 401);
  assert.equal((await call(env, "/api/changelog/known")).status, 401);
  assert.equal((await post({ ...env, CHANGELOG_TOKEN: undefined }, { entries: [entry()] })).status, 503);
  assert.equal((await post({ ...env, ADMIN_TOKEN: "a".repeat(40) }, { entries: [entry()] }, "a".repeat(40))).status, 401, "the tickets admin token doesn't work here");
});

test("ingest: stores entries and skips, once each; known lists both", async () => {
  const env = mkEnv();
  const res = await post(env, { entries: [entry()], skipped: [{ sha: sha("b"), reason: "version bump" }] });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, inserted: 1, skipped: 1, rejected: [] });
  const again = await (await post(env, { entries: [entry({ title: "Changed" })], skipped: [{ sha: sha("b") }] })).json();
  assert.deepEqual([again.inserted, again.skipped], [0, 0], "a commit is stored once; a repeat changes nothing");
  const row = env.DB.db.prepare("SELECT * FROM changelog_entries").get();
  assert.equal(row.title, "Pick an agent from your chats");
  assert.equal(row.slug, "aaaaaaa-pick-an-agent-from-your-chats");
  assert.equal(row.notified_at, null, "a new entry waits to be emailed");
  assert.deepEqual(JSON.parse(row.categories), ["agents"]);
  const known = await (await call(env, "/api/changelog/known", { headers: { authorization: `Bearer ${TOKEN}` } })).json();
  assert.deepEqual(known.shas.sort(), [sha("a"), sha("b")]);
});

test("ingest: a backfill is stored as already notified", async () => {
  const env = mkEnv();
  await post(env, { entries: [entry()], backfill: true });
  assert.ok(env.DB.db.prepare("SELECT notified_at FROM changelog_entries").get().notified_at);
});

test("ingest: bad entries are refused by sha, good ones in the same post are kept", async () => {
  const env = mkEnv();
  const res = await post(env, { entries: [entry(), entry({ sha: sha("c"), changeType: "chore" }), entry({ sha: "nope" }), entry({ sha: sha("d"), title: "" })] });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.inserted, 1);
  assert.deepEqual(body.rejected, [sha("c"), "nope", sha("d")]);
});

test("ingest: entries are normalized: unknown areas dropped, at most 3 areas and 4 bullets", () => {
  const e = validEntry(entry({ categories: ["chat", "nope", "chat", "voice", "board", "agents"], bullets: ["1", "2", " ", "3", "4", "5", 6], pr: -1, shippedAt: "2026-12-12T10:40:00-08:00" }));
  assert.deepEqual(e.categories, ["chat", "voice", "board"]);
  assert.deepEqual(e.bullets, ["1", "2", "3", "4"]);
  assert.equal(e.pr, null);
  assert.equal(e.shippedAt, "2026-12-12T18:40:00.000Z");
  assert.equal(validEntry(entry({ title: "x".repeat(201) })), null);
  assert.equal(validEntry(entry({ shippedAt: "soon" })), null);
});

test("ingest: a post may carry at most 100 items, and must be JSON", async () => {
  const env = mkEnv();
  assert.equal((await post(env, { skipped: Array.from({ length: 101 }, (_, i) => ({ sha: i.toString(16).padStart(40, "0") })) })).status, 413);
  const bad = await call(env, "/api/changelog/entries", { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: "{" });
  assert.equal(bad.status, 400);
});

test("slugs: FF's short sha plus the title; a title with no ASCII words is the short sha alone", () => {
  assert.equal(slugFor("0123456789abcdef", "Voice: sends after 3 s!"), "0123456-voice-sends-after-3-s");
  assert.equal(slugFor("0123456789abcdef", "日本語"), "0123456");
  assert.equal(slugFor("0123456789abcdef", `${"a".repeat(59)} b`), `0123456-${"a".repeat(59)}`, "no trailing dash after the cut");
});

test("ingest: two commits that would share a slug both land; the second takes its full sha", async () => {
  const env = mkEnv();
  const twin = "a".repeat(7) + "b".repeat(33);
  await post(env, { entries: [entry()] });
  const res = await (await post(env, { entries: [entry({ sha: twin }), entry({ sha: "a".repeat(7) + "c".repeat(33) })] })).json();
  assert.equal(res.inserted, 2);
  const slugs = env.DB.db.prepare("SELECT slug FROM changelog_entries ORDER BY slug").all().map((r) => r.slug);
  assert.deepEqual(slugs, ["aaaaaaa-pick-an-agent-from-your-chats", `${"a".repeat(7) + "b".repeat(33)}-pick-an-agent-from-your-chats`, `${"a".repeat(7) + "c".repeat(33)}-pick-an-agent-from-your-chats`].sort());
  // Entry 55 of the next post shares a slug with a stored one: the lookup must find it in the second part.
  const many = Array.from({ length: 60 }, (_, i) => entry({ sha: (i + 16).toString(16).padStart(7, "0").padEnd(40, "1") }));
  many[55] = entry({ sha: "a".repeat(7) + "d".repeat(33) });
  const prepare = env.DB.prepare.bind(env.DB);
  const lookups = [];
  env.DB.prepare = (sql) => {
    if (/^\s*SELECT\s+slug/i.test(sql)) lookups.push(sql.split("?").length - 1);
    return prepare(sql);
  };
  try {
    assert.equal((await (await post(env, { entries: many })).json()).inserted, 60);
  } finally {
    env.DB.prepare = prepare;
  }
  assert.deepEqual(lookups, [50, 10], "looked up in parts of 50");
  assert.ok(env.DB.db.prepare("SELECT 1 FROM changelog_entries WHERE slug = ?").get(`${"a".repeat(7) + "d".repeat(33)}-pick-an-agent-from-your-chats`));
});

test("ingest: a failed write is a JSON 500, and bad skip shas are refused", async () => {
  const env = mkEnv();
  const bad = await (await post(env, { skipped: [{ sha: "nope" }, { sha: sha("e") }, { sha: [sha("e")] }, {}], entries: [{ sha: 7 }, null, { sha: " " }, { sha: "x".repeat(200) }] })).json();
  assert.deepEqual([bad.ok, bad.skipped, bad.rejected], [false, 1, ["entries[0]", "entries[1]", "entries[2]", "x".repeat(80), "nope", "skipped[2]", "skipped[3]"]]);
  const blank = await (await post(env, { skipped: [{ sha: "" }] })).json();
  assert.deepEqual(blank.rejected, ["skipped[0]"]);
  const broken = mkEnv();
  broken.DB.batch = async () => { throw new Error("D1 down"); };
  const res = await post(broken, { entries: [entry()] });
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { ok: false, error: "store_failed" });
  const down = mkEnv();
  const prepare = down.DB.prepare.bind(down.DB);
  down.DB.prepare = (sql) => (sql.startsWith("SELECT slug") ? { bind: () => ({ all: async () => { throw new Error("D1 down"); } }) } : prepare(sql));
  const lookup = await post(down, { entries: [entry({ sha: sha("f") })] });
  assert.deepEqual([lookup.status, await lookup.json()], [500, { ok: false, error: "store_failed" }]);
});

test("ingest: unknown API paths and methods are 404s", async () => {
  const env = mkEnv();
  const auth = { authorization: `Bearer ${TOKEN}` };
  assert.equal((await call(env, "/api/changelog/entries", { headers: auth })).status, 404);
  assert.equal((await call(env, "/api/changelog/known", { method: "POST", headers: auth })).status, 404);
});

test("handled.json: every handled sha, entries and skips, without a token or skip reasons", async () => {
  const env = mkEnv();
  await post(env, { entries: [entry()], skipped: [{ sha: sha("b"), reason: "version bump" }] });
  const res = await call(env, "/changelog/handled.json");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/json/);
  assert.match(res.headers.get("cache-control"), /^public/);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ["shas"], "only shas: a skip's reason stays private");
  assert.deepEqual(body.shas, [sha("a"), sha("b")], "in sha order, so the body is stable");
  assert.equal((await call(env, "/changelog/handled.json", { method: "HEAD" })).status, 200);
  const broken = { ...env, DB: { prepare() { throw new Error("D1 down"); } } };
  const down = await call(broken, "/changelog/handled.json");
  assert.equal(down.status, 503, "a failed read is an error, never an empty list");
  assert.equal(down.headers.get("cache-control"), "no-store");
  assert.equal((await call({ ...env, CHANGELOG_TOKEN: undefined }, "/changelog/handled.json")).status, 200, "needs no token");
  assert.equal((await call(env, "/changelog/handled.json", { method: "POST" })).status, 405);
});

test("RSS: at most the 100 newest entries", async () => {
  const env = mkEnv();
  const many = Array.from({ length: 101 }, (_, i) => entry({ sha: i.toString(16).padStart(7, "0").padEnd(40, "0"), shippedAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString() }));
  await post(env, { entries: many.slice(0, 60) });
  await post(env, { entries: many.slice(60) });
  const xml = await (await call(env, "/changelog/rss.xml")).text();
  assert.equal(xml.match(/<item>/g).length, 100);
  assert.doesNotMatch(xml, /yoke-0{40}</, "the oldest is the one left out");
  assert.match(xml, /yoke-0000064/, "the newest is in");
});

test("page: a release with an unreadable date is left off the timeline", () => {
  assert.deepEqual(timeline([], [{ tag: "v0.1.0", name: "x", date: "soon" }]), []);
});

// ---- Page -----------------------------------------------------------------------------------------------

test("page: stat boxes keep all-time totals and initially show daily velocity", () => {
  const now = Date.parse("2026-12-12T20:00:00Z");
  const list = [entry(), entry({ changeType: "bug_fix" }), entry({ changeType: "bug_fix", shippedAt: "2026-10-01T00:00:00Z" })].map(validEntry);
  assert.deepEqual(stats(list, now), { total: 3, feature: 1, enhancement: 0, bug_fix: 1 });
  const html = renderPage(list, [], now);
  assert.match(html, /data-only-type="" aria-pressed="true"><span class="cl-stat-label">Total changes<\/span><span class="cl-stat-n">3</);
  assert.match(html, /data-only-type="bug_fix"[^>]*><span class="cl-stat-label">Bugs fixed in the past day<\/span><span class="cl-stat-n">1</);
});

test("page: the Area filter lists only areas in use, most common first; Type lists all three", () => {
  const html = renderPage([entry({ categories: ["board"] }), entry({ sha: sha("b"), categories: ["voice", "board"] })].map(validEntry), []);
  const areas = html.slice(html.indexOf('class="cl-areas"'), html.indexOf("cl-active"));
  assert.match(areas, /data-cat="board"[\s\S]*data-cat="voice"/);
  assert.doesNotMatch(areas, /data-cat="chat"/);
  assert.match(html, /data-type="feature" aria-pressed="false">Feature<[\s\S]*data-type="enhancement"[\s\S]*data-type="bug_fix" aria-pressed="false">Bug Fix</);
});

test("page: an entry has its date, type and area badges, and a title that expands to summary and bullets", () => {
  const html = timeline([validEntry(entry())], []).find((h) => h.includes('class="cl-entry"'));
  assert.match(html, /<li class="cl-entry" id="aaaaaaa-pick-an-agent-from-your-chats" data-type="feature" data-cats="agents">/);
  assert.match(html, /<time datetime="2026-12-12T18:40:00.000Z">Dec 12, 2026<\/time> <span>10:40 AM PST<\/span>/);
  assert.match(html, /class="cl-type cl-feature" data-type="feature"[^>]*>Feature<\/button><span class="cl-in">in<\/span><button type="button" class="cl-cat" data-cat="agents"[^>]*>AI agents</);
  assert.match(html, /<details open>\s*<summary aria-label="Pick an agent from your chats">Pick an agent from your chats<span class="section-copy-at">&#8288;<a class="section-copy" href="\/changelog\?item=aaaaaaa-pick-an-agent-from-your-chats" [^>]*>.*?<\/a><\/span><\/summary><span [^>]*><\/span>\s*<div class="cl-body"><p>Adding an agent is now one click.<\/p><ul><li>No chat IDs to paste<\/li><\/ul><\/div>/);
});

test("page: releases are milestones placed by publish time, above the changes they shipped", () => {
  const items = timeline(
    [validEntry(entry({ shippedAt: "2026-12-12T18:40:00Z" })), validEntry(entry({ sha: sha("b"), title: "Later", shippedAt: "2026-12-12T19:00:00Z" })), validEntry(entry({ sha: sha("c"), title: "Same time", shippedAt: "2026-12-12T18:48:56Z" }))],
    [{ tag: "v0.1.6", name: "Yoke v0.1.6", date: "2026-12-12T23:00:00Z", published: "2026-12-12T18:48:56Z" }],
  );
  const order = items.map((h) => (h.match(/id="([^"]+)"/) || [])[1]).filter(Boolean);
  assert.deepEqual(order, ["agents-bbbbbbb", "bbbbbbb-later", "v0.1.6", "agents-aaaaaaa", "ccccccc-same-time", "aaaaaaa-pick-an-agent-from-your-chats"]);
  assert.match(items.find((h) => h.includes("cl-milestone")), /<li class="cl-milestone" id="v0.1.6">[\s\S]*<time datetime="2026-12-12T18:48:56Z">Dec 12, 2026<\/time> <span>10:48 AM PST<\/span>[\s\S]*<a class="version" href="https:\/\/github.com\/yoke-is\/yoke\/releases\/tag\/v0.1.6">v0.1.6<\/a> released<\/p>/);
});

test("page: entry text is escaped", () => {
  const html = timeline([validEntry(entry({ title: "<script>x</script>", summary: `a "b" & c`, bullets: ["<img src=x>"] }))], []).join("");
  assert.doesNotMatch(html, /<script>x|<img src=x>/);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.match(html, /a &quot;b&quot; &amp; c/);
});

test("page: between releases, changes sit in sections under headings, as in the app's What's new", () => {
  const at = (h) => `2026-12-12T${h}:00:00Z`;
  const items = timeline([
    entry({ sha: sha("a"), title: "Board one", shippedAt: at("20"), categories: ["board"] }),
    entry({ sha: sha("b"), title: "A fix", shippedAt: at("19"), changeType: "bug_fix", categories: ["chat"] }),
    entry({ sha: sha("c"), title: "Chat one", shippedAt: at("18"), categories: ["chat", "board"] }),
    entry({ sha: sha("d"), title: "Board two", shippedAt: at("17"), categories: ["board"] }),
    entry({ sha: sha("e"), title: "No area", shippedAt: at("16"), categories: [] }),
    entry({ sha: sha("f"), title: "Before the release", shippedAt: at("10"), categories: ["board"] }),
  ].map(validEntry), [{ tag: "v0.1.6", name: "Yoke v0.1.6", date: at("12"), published: at("12") }]);
  const order = items.map((h) => (h.match(/data-section="([^"]+)"/) || h.match(/id="([^"]+)"/))[1]);
  assert.deepEqual(order, ["board", "aaaaaaa-board-one", "ddddddd-board-two", "chat", "ccccccc-chat-one", "more", "eeeeeee-no-area",
    "fixes", "bbbbbbb-a-fix", "v0.1.6", "board", "fffffff-before-the-release"]);
  assert.match(items[0], /^\s*<li class="cl-section" data-section="board"><h2 id="board-ddddddd">Task board<\/h2><\/li>$/);
  assert.match(items[7], /<h2 id="fixes-bbbbbbb">Fixes<\/h2>/);
});

test("page: no section or entry shows a drawing", () => {
  const all = [...CATEGORIES.map(([key]) => [key]), []].flatMap((categories, i) => ["feature", "bug_fix"].map((changeType, j) =>
    validEntry(entry({ sha: (i * 2 + j).toString(16).padStart(40, "0"), categories, changeType }))));
  const images = renderPage(all, []).match(/<img [^>]*>/g);
  assert.ok(images.length > 0);
  for (const img of images) assert.match(img, /src="\/changelog-pictures\/[a-z-]+\.webp"/);
});

test("page: an entry reads date, labels, picture, then its words, and the picture links to its full size", () => {
  const [html] = timeline([validEntry(entry({ title: "Reply threads open beside the chat", categories: ["chat", "design"] }))], []).filter((h) => h.includes("cl-entry"));
  const order = ["cl-when", "cl-badges", "cl-shot", "<summary ", "cl-body"].map((c) => html.indexOf(c));
  assert.ok(order.every((at) => at > 0));
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
  assert.match(html, /<a class="cl-shot" href="\/changelog-pictures\/reply\.webp" aria-label="Show larger: A message and its reply in a thread, open beside the chat"><img src="\/changelog-pictures\/reply\.webp" alt="A message and its reply in a thread, open beside the chat" width="1800" height="1012" loading="lazy"/);
});

test("page: labels say which part of Yoke a change is in, and what that part is", () => {
  const [html] = timeline([validEntry(entry({ categories: ["chat", "board"] }))], []).filter((h) => h.includes("cl-entry"));
  assert.match(html, />Feature<\/button><span class="cl-in">in<\/span><button type="button" class="cl-cat" data-cat="chat" title="Talking with your agents and teammates in a project\. Click to see only these changes\.">Project chat<\/button>/);
  assert.match(html, /data-cat="board"[^>]*>Task board</);
  const [none] = timeline([validEntry(entry({ categories: [] }))], []).filter((h) => h.includes("cl-entry"));
  assert.doesNotMatch(none, /cl-in/);
});

test("pictures: a title gets its own feature's picture, an unmatched feature its area's, and an unmatched fix none", () => {
  const pick = (title, categories = ["chat"], changeType = "feature") => pictureFor({ title, categories, changeType })?.src.match(/([a-z-]+)\.webp$/)[1] ?? null;
  assert.equal(pick("Steer a busy agent mid-task with Option+Enter"), "steer");
  assert.equal(pick("Limit a channel to specific agents"), "channel-agents", "the narrow row wins over channels");
  assert.equal(pick("Give each agent its own autonomy level"), "agent-autonomy");
  assert.equal(pick("Keep reading replies aloud as they arrive", ["voice", "chat"]), "read-aloud");
  assert.equal(pick("Talk to Concierge with your voice", ["voice"]), "send-now");
  assert.equal(pick("Change an agent’s autonomy right from its live view"), "agent-autonomy", "a curly apostrophe reads as a straight one");
  assert.equal(pick("Board uses less background memory while it stays up to date", ["performance", "board"]), "board-kinds", "a Mac's memory isn't Memory");
  assert.equal(pick("See who's consulted and informed on each task", ["board"]), "arci-rows");
  assert.equal(pick("Stay informed when an agent finishes", ["agents"]), "agent-counts", "an ordinary informed");
  assert.equal(pick("React to chat messages with a quick emoji"), "reactions");
  assert.equal(pick("React to an agent's reply"), "reactions");
  assert.equal(pick("Agents react to messages sooner", ["agents"]), "agent-counts", "an ordinary react to");
  assert.equal(pick("React to and annotate images in chat", ["chat"]), "reply-mentions", "not the emoji picker");
  assert.equal(pick("Add agent account menu stays open while the app refreshes", ["agents"], "bug_fix"), null, "not your own account menu");
  assert.equal(pick("Account menu stays open while the project refreshes", ["accounts"], "bug_fix"), "account-menu");
  assert.equal(pick("Sketches keep their channel after Yoke restarts", ["chat"], "bug_fix"), null);
  assert.equal(pick("Safer site previews keep sensitive files private", ["security"]), "project-audit", "not the product form");
  assert.equal(pick("Speak no longer charges replies it can't play", ["voice"], "bug_fix"), null, "not the send countdown");
  assert.equal(pick("Chat replies appear almost instantly"), "reply-mentions");
  assert.equal(pick("Clearer sign-in prompt", ["updates"]), null, "an area with no picture");
  assert.equal(pick("Clearer sign-in prompt", ["updates", "agents"]), "agent-counts", "the first area that has one");
  assert.equal(pick("Chat no longer jumps", ["chat"], "bug_fix"), null);
  assert.equal(pick("Channels load as soon as your swarm is ready", ["chat"], "bug_fix"), "channels");
});

test("pictures: every file has a row and every row its file, at the size it says, wide enough to show large", () => {
  const dir = new URL("../public/changelog-pictures/", import.meta.url);
  assert.deepEqual(readdirSync(dir).filter((f) => f !== "README.md").sort(), PICTURES.map((p) => p.src.split("/").pop()).sort());
  for (const { src, width, height, alt } of PICTURES) {
    const bytes = readFileSync(new URL(`../public${src}`, import.meta.url));
    assert.equal(bytes.subarray(8, 16).toString(), "WEBPVP8 ", src);
    assert.deepEqual([bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff], [width, height], src);
    assert.ok(width >= 760 && Math.abs(width / height - 16 / 9) < 0.02, `${src} is ${width}×${height}`);
    assert.ok(alt.length > 10, src);
  }
});

test("pictures: the two menus' descriptions name the groups their pictures show", () => {
  const alt = (id) => PICTURES.find((p) => p.src === `/changelog-pictures/${id}.webp`).alt;
  assert.equal(alt("mention-menu"), "The message box’s @ menu, with people, agents, chats and epics in groups");
  assert.equal(alt("command-k"), "Command-K with results drawn like the @ menu: people, agents, settings and actions in groups");
});

test("pictures: an area's picture links to a section that is on the Features page", () => {
  const features = readFileSync(new URL("../public/features.html", import.meta.url), "utf8");
  assert.deepEqual(Object.keys(AREA_PICTURES), ["chat", "voice", "board", "agents", "teams", "setup", "security"]);
  for (const { feature } of Object.values(AREA_PICTURES)) assert.ok(features.includes(`id="${feature}"`), feature);
});

test("page: served from D1 with releases, the site's CSP, the filter script and a 1-minute cache", async () => {
  const env = mkEnv();
  releasesFeed({ "v0.1.6": "2026-12-12T18:48:56Z" });
  await post(env, { entries: [entry()] });
  const res = await call(env, "/changelog");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /script-src 'self'/);
  assert.equal(res.headers.get("cache-control"), "public, max-age=60, no-transform");
  const html = await res.text();
  assert.match(html, /<script src="\/changelog.js" defer><\/script>/);
  assert.match(html, /id="v0.1.6"[\s\S]*id="aaaaaaa-pick-an-agent-from-your-chats"/);
  assert.match(html, /<link rel="alternate" type="application\/rss\+xml" href="\/changelog\/rss\.xml"/);
});

// ---- Paging ---------------------------------------------------------------------------------------------

// n changes an hour apart, newest first, alternating types and areas, with a release every 40 changes.
function history(n) {
  const types = ["feature", "enhancement", "bug_fix"], areas = ["board", "chat", "voice", "agents"];
  const at = (i) => new Date(Date.parse("2026-12-17T00:00:00Z") - i * 3_600_000).toISOString();
  const entries = Array.from({ length: n }, (_, i) => validEntry({
    sha: i.toString(16).padStart(40, "0"), title: `Change number ${i} with a title of a usual length for the timeline`,
    summary: "A summary of about the usual length, saying in plain words what changed for people using Yoke and why it matters.",
    bullets: ["One specific detail about the change", "Another specific detail about it"], shippedAt: at(i),
    changeType: types[i % 3], categories: [areas[i % 4]],
  }));
  const releases = Array.from({ length: Math.ceil(n / 40) }, (_, k) => ({ tag: `v0.${k}.0`, published: at(k * 40 - 0.5) }));
  return { entries, releases };
}
const idsIn = (html, cls) => [...html.matchAll(new RegExp(`<li class="${cls}" id="([^"]+)"`, "g"))].map((m) => m[1]);
const view = (q) => viewOf(new URLSearchParams(q));

test("paging: each page holds 50 changes; every change and release is on exactly one page", () => {
  const { entries, releases } = history(120);
  const pages = [1, 2, 3].map((p) => renderPage(entries, releases, Date.now(), view(`page=${p}`)));
  assert.deepEqual(pages.map((h) => idsIn(h, "cl-entry").length), [50, 50, 20]);
  // Within a release, changes sit in sections, so a page holds the next 50 changes in section order.
  assert.deepEqual(pages.map((h) => idsIn(h, "cl-entry").sort()), [0, 50, 100].map((n) => entries.slice(n, n + 50).map((e) => e.slug).sort()));
  assert.deepEqual(pages.flatMap((h) => idsIn(h, "cl-milestone")), releases.map((r) => r.tag));
  // v0.0.0 is newer than every change; v0.1.0 ships change 40 onward; a release at a page's edge heads the later page.
  assert.match(pages[0], /<ol class="timeline cl-timeline"[^>]*>\s*<li class="cl-milestone" id="v0.0.0"/);
  assert.match(pages[0], /<a class="cl-older" href="\/changelog\?page=2">Show older changes<\/a>/);
  assert.doesNotMatch(pages[0], /cl-newer/);
  assert.match(pages[2], /<a class="cl-newer" href="\/changelog\?page=2">Newer changes<\/a>/);
  assert.doesNotMatch(pages[2], /cl-older/);
  assert.match(pages[1], /data-matching="120" data-total="120" data-page="2" data-pages="3"/);
  assert.equal(idsIn(renderPage(entries, releases, Date.now(), view("page=9")), "cl-entry").at(-1), entries.at(-1).slug, "past the end is the last page");
});

test("paging: a release between two pages heads the later one", () => {
  const { entries, releases } = history(100);
  const edge = { tag: "v9.0.0", published: new Date(Date.parse(entries[49].shippedAt) - 60_000).toISOString() };
  const [one, two] = [1, 2].map((p) => renderPage(entries, [...releases, edge], Date.now(), view(`page=${p}`)));
  assert.ok(!idsIn(one, "cl-milestone").includes("v9.0.0"));
  assert.match(two, /<ol class="timeline cl-timeline"[^>]*>\s*<li class="cl-milestone" id="v9.0.0"/);
});

test("paging: filters apply before paging, so older matches are found, and the page links keep them", () => {
  const { entries, releases } = history(400);
  const html = renderPage(entries, releases, Date.now(), view("type=bug_fix&area=board"));
  const want = entries.filter((e) => e.changeType === "bug_fix" && e.categories.includes("board"));
  assert.equal(want.length, 33);
  assert.deepEqual(idsIn(html, "cl-entry"), want.map((e) => e.slug), "the oldest match, change 392, is on the first page");
  assert.match(html, /data-matching="33" data-total="400"/);
  const many = view("type=feature,enhancement&area=chat&area=nonsense");
  assert.deepEqual([many.types, many.cats], [["feature", "enhancement"], ["chat"]], "unknown values are dropped");
  assert.deepEqual(view("type=constructor&type=__proto__&area=toString&area=hasOwnProperty"), { types: [], cats: [], contributor: null, page: 1, item: null }, "so are an object's own names");
  const wide = renderPage(entries, releases, Date.now(), view("area=chat"));
  assert.equal(idsIn(wide, "cl-entry").length, 50);
  assert.match(wide, /<a class="cl-older" href="\/changelog\?area=chat&amp;page=2">/);
  assert.match(wide, /<p class="changelog-error cl-none" hidden>/, "the no-match note stays hidden while some match");
  assert.match(renderPage(entries, releases, Date.now(), view("type=bug_fix&area=nonsense")), /data-matching="133"/);
});

test("paging: ?item= opens the page holding that change or release, unfiltered", () => {
  const { entries, releases } = history(200);
  const old = entries[163];
  const html = renderPage(entries, releases, Date.now(), view(`item=${old.slug}&type=feature`));
  assert.ok(idsIn(html, "cl-entry").includes(old.slug));
  assert.match(html, /data-page="4"/);
  assert.match(html, /<a class="cl-newer" href="\/changelog\?page=3">/, "its links are the unfiltered pages");
  assert.match(renderPage(entries, releases, Date.now(), view("item=v0.3.0")), /data-page="3"[\s\S]*id="v0.3.0"/);
  assert.match(renderPage(entries, releases, Date.now(), view("item=no-such")), /data-page="1"/);
});

test("paging: the first load of a 1,500-change history is under 200 KB", async () => {
  const { entries } = history(1500);
  const env = mkEnv();
  globalThis.fetch = async () => new Response("down", { status: 500 });
  for (let i = 0; i < entries.length; i += 100) await post(env, { entries: entries.slice(i, i + 100) });
  const html = await (await call(env, "/changelog")).text();
  assert.equal(idsIn(html, "cl-entry").length, 50);
  assert.ok(html.length < 200_000, `${html.length} bytes`);
  const older = await (await call(env, "/changelog?area=voice&page=7")).text();
  assert.equal(idsIn(older, "cl-entry").length, 50);
  assert.ok(idsIn(older, "cl-entry").every((id) => entries.find((e) => e.slug === id).categories.includes("voice")));
});

// ---- Release dates --------------------------------------------------------------------------------------

const sendDates = (env, body, token = TOKEN) => call(env, "/api/changelog/releases", {
  method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
});
const milestoneAt = (html, tag) => (html.match(new RegExp(`id="${tag}">\\s*<div class="cl-when"><time datetime="([^"]+)"`)) || [])[1];

test("release dates: need the changelog token", async () => {
  const env = mkEnv();
  assert.equal((await sendDates(env, { releases: [] }, "x".repeat(40))).status, 401);
  assert.equal((await sendDates({ ...env, CHANGELOG_TOKEN: undefined }, { releases: [] })).status, 503);
});

test("release dates: a sent date replaces the feed's edit time when GitHub's lookup is refused", async () => {
  const env = mkEnv();
  // The feed has v0.1.6 at its last edit; every REST lookup is refused, as on Cloudflare's shared IPs.
  const feed = `<?xml version="1.0"?><feed>${release("v0.1.6", "2026-12-12T19:28:24Z")}${release("v0.1.5", "2026-12-12T19:28:20Z")}</feed>`;
  globalThis.fetch = async (url) => (String(url).includes("/releases/tags/") ? new Response("rate limited", { status: 403 }) : new Response(feed));
  assert.equal(milestoneAt(await (await call(env, "/changelog")).text(), "v0.1.6"), "2026-12-12T19:28:24Z");

  const res = await sendDates(env, { releases: [{ tag: "v0.1.6", published: "2026-12-12T18:48:56Z" }, { tag: "v0.1.5", published: "2026-12-12T18:37:17Z" }] });
  assert.deepEqual([res.status, await res.json()], [200, { ok: true, updated: 2 }]);
  const html = await (await call(env, "/changelog")).text();
  assert.equal(milestoneAt(html, "v0.1.6"), "2026-12-12T18:48:56Z");
  assert.equal(milestoneAt(html, "v0.1.5"), "2026-12-12T18:37:17Z");
  const stored = JSON.parse(env.DB.db.prepare("SELECT json FROM releases_cache").get().json);
  assert.ok(stored.every((r) => !r.lookupFailedAt), "a sent date clears the failed lookup's mark");
  assert.deepEqual((await (await sendDates(env, { releases: [{ tag: "v0.1.6", published: "2026-12-12T18:48:56Z" }] })).json()).updated, 0);
});

test("release dates: a release not stored yet shows at once, and the feed's refresh keeps its date", async () => {
  const env = mkEnv();
  await sendDates(env, { releases: [{ tag: "v0.1.7", published: "2026-12-13T01:00:00Z" }] });

  // The view shows the stored copy; it is stored as stale, so the same view merges the feed in (name and
  // edit time) in the background and keeps the sent date.
  const feed = `<?xml version="1.0"?><feed>${release("v0.1.7", "2026-12-13T02:00:00Z")}</feed>`;
  globalThis.fetch = async (url) => (String(url).includes("/releases/tags/") ? new Response("no", { status: 403 }) : new Response(feed));
  const bg = [];
  const html = await (await worker.fetch(new Request("https://yoke.is/changelog"), env, { waitUntil: (p) => bg.push(p) })).text();
  assert.equal(milestoneAt(html, "v0.1.7"), "2026-12-13T01:00:00Z");
  assert.equal(bg.length, 1);
  await Promise.all(bg);
  const [r] = JSON.parse(env.DB.db.prepare("SELECT json FROM releases_cache").get().json);
  assert.deepEqual([r.tag, r.name, r.date, r.published], ["v0.1.7", "Yoke v0.1.7", "2026-12-13T02:00:00Z", "2026-12-13T01:00:00Z"]);
});

test("release dates: nothing to change writes nothing", async () => {
  const env = mkEnv();
  assert.deepEqual(await (await sendDates(env, { releases: [] })).json(), { ok: true, updated: 0 });
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM releases_cache").get().n, 0);
});

test("release dates: a row from before the Atom feed is replaced and stored as stale", async () => {
  const env = mkEnv();
  env.DB.db.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, ?, ?)").run('[{"tag":"v0.1.0","body":"old"}]', new Date().toISOString());
  await sendDates(env, { releases: [{ tag: "v0.1.6", published: "2026-12-12T18:48:56Z" }] });
  const row = env.DB.db.prepare("SELECT json, fetched_at FROM releases_cache").get();
  assert.deepEqual(JSON.parse(row.json).map((r) => r.tag), ["v0.1.6"]);
  assert.equal(row.fetched_at, new Date(0).toISOString());
});

test("release dates: a write that loses a race to another is redone on the new row", async () => {
  const env = mkEnv();
  await sendDates(env, { releases: [{ tag: "v0.1.5", published: "2026-12-12T18:37:17Z" }] });
  // Between this post's read and its write, another post stores v0.1.4.
  const { prepare } = env.DB;
  let raced = false;
  env.DB.prepare = (sql) => {
    const st = prepare(sql);
    if (!raced && sql.startsWith("UPDATE releases_cache SET json")) {
      raced = true;
      env.DB.db.prepare("UPDATE releases_cache SET json = ?").run(JSON.stringify([
        { tag: "v0.1.5", name: "v0.1.5", date: "2026-12-12T18:37:17Z", published: "2026-12-12T18:37:17Z" },
        { tag: "v0.1.4", name: "v0.1.4", date: "2026-12-12T06:17:51Z", published: "2026-12-12T06:17:51Z" }]));
    }
    return st;
  };
  assert.equal((await sendDates(env, { releases: [{ tag: "v0.1.6", published: "2026-12-12T18:48:56Z" }] })).status, 200);
  const tags = JSON.parse(env.DB.db.prepare("SELECT json FROM releases_cache").get().json).map((r) => r.tag);
  assert.deepEqual(tags, ["v0.1.6", "v0.1.5", "v0.1.4"]);
});

test("release dates: a refresh's claim on fetched_at between the read and the write is kept", async () => {
  const env = mkEnv();
  await sendDates(env, { releases: [{ tag: "v0.1.5", published: "2026-12-12T18:37:17Z" }] });
  const claimed = "2026-12-12T21:00:00.000Z";
  const { prepare } = env.DB;
  let raced = false;
  env.DB.prepare = (sql) => {
    if (!raced && sql.startsWith("UPDATE releases_cache SET json")) {
      raced = true;
      env.DB.db.prepare("UPDATE releases_cache SET fetched_at = ?").run(claimed);
    }
    return prepare(sql);
  };
  assert.equal((await sendDates(env, { releases: [{ tag: "v0.1.6", published: "2026-12-12T18:48:56Z" }] })).status, 200);
  const row = env.DB.db.prepare("SELECT json, fetched_at FROM releases_cache").get();
  assert.equal(row.fetched_at, claimed);
  assert.deepEqual(JSON.parse(row.json).map((r) => r.tag), ["v0.1.6", "v0.1.5"]);
});

test("release dates: a bad tag or date refuses the post and stores nothing", async () => {
  const env = mkEnv();
  for (const bad of [{ tag: "v0.2.0-beta.1", published: "2026-12-13T01:00:00Z" }, { tag: "<b>", published: "2026-12-13T01:00:00Z" },
    { tag: "v0.2.0", published: "yesterday" }, { tag: "v0.2.0", published: "2026-13-45T01:00:00Z" },
    { tag: "v0.2.0", published: "2026-02-31T00:00:00Z" }, { tag: "v0.2.0" }, null,
    { tag: ["v0.2.0"], published: "2026-12-13T01:00:00Z" }, { tag: "v0.2.0", published: ["2026-12-13T01:00:00Z"] }]) {
    assert.equal((await sendDates(env, { releases: [bad] })).status, 422, JSON.stringify(bad));
  }
  const twice = { tag: "v0.2.0", published: "2026-12-13T01:00:00Z" };
  assert.equal((await sendDates(env, { releases: [twice, { ...twice, published: "2026-12-13T02:00:00Z" }] })).status, 422);
  assert.equal((await sendDates(env, { releases: "v0.2.0" })).status, 400);
  assert.equal((await call(env, "/api/changelog/releases", { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: "{" })).status, 400);
  assert.equal((await call(env, "/api/changelog/releases", { headers: { authorization: `Bearer ${TOKEN}` } })).status, 404);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM releases_cache").get().n, 0);
});

test("page: with no entries and no releases, an empty state; if GitHub is down, entries still show", async () => {
  const env = mkEnv();
  globalThis.fetch = async () => new Response("down", { status: 500 });
  assert.match(await (await call(env, "/changelog")).text(), /No entries yet/);
  await post(env, { entries: [entry()] });
  assert.match(await (await call(env, "/changelog")).text(), /Pick an agent from your chats/);
});

// The tags X's and LinkedIn's crawlers read; `name` is og:* (property) or twitter:* (name).
const metaTag = (html, key) => {
  const attr = key.startsWith("og:") ? "property" : "name";
  return html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)">`))?.[1];
};

test("page: a link card for the changelog, and one for each entry its ?item= link names", async () => {
  const env = mkEnv();
  globalThis.fetch = async () => new Response("down", { status: 500 });
  await post(env, { entries: [entry({ summary: "Adding an agent is now one click & \"done\"." }), entry({ sha: sha("b"), title: "Fast & \"fair\" <board>" })] });
  const card = async (path) => {
    const html = await (await call(env, path)).text();
    return Object.fromEntries(["og:type", "og:url", "og:title", "og:description", "og:image", "og:image:width", "og:image:height", "og:image:alt",
      "twitter:card", "twitter:title", "twitter:description", "twitter:image"].map((k) => [k, metaTag(html, k)]));
  };
  const page = await card("/changelog");
  assert.equal(page["og:title"], "Changelog · Yoke");
  assert.equal(page["og:url"], "https://yoke.is/changelog");
  assert.equal(page["og:description"], "Everything we ship to Yoke, and why.");
  for (const c of [page, await card("/changelog?item=aaaaaaa-pick-an-agent-from-your-chats")]) {
    assert.equal(c["twitter:card"], "summary_large_image");
    assert.equal(c["og:image"], "https://yoke.is/og.png");
    assert.equal(c["twitter:image"], "https://yoke.is/og.png");
    assert.deepEqual([c["og:image:width"], c["og:image:height"]], ["1200", "630"]);
    assert.ok(c["og:image:alt"]);
    assert.equal(c["twitter:title"], c["og:title"]);
    assert.equal(c["twitter:description"], c["og:description"]);
  }
  const item = await card("/changelog?item=aaaaaaa-pick-an-agent-from-your-chats");
  assert.equal(item["og:title"], "Pick an agent from your chats · Yoke changelog");
  assert.equal(item["og:description"], "Adding an agent is now one click &amp; &quot;done&quot;.");
  assert.equal(item["og:url"], "https://yoke.is/changelog?item=aaaaaaa-pick-an-agent-from-your-chats");
  const html = await (await call(env, "/changelog?item=aaaaaaa-pick-an-agent-from-your-chats")).text();
  // Item links are views of one page: search engines get /changelog, share cards get the item.
  assert.match(html, /<link rel="canonical" href="https:\/\/yoke.is\/changelog">/, "canonical stays the page");
  assert.match(html, /<meta property="og:url" content="https:\/\/yoke.is\/changelog\?item=aaaaaaa-pick-an-agent-from-your-chats">/);
  const escaped = await card("/changelog?item=bbbbbbb-fast-fair-board");
  assert.equal(escaped["og:title"], "Fast &amp; &quot;fair&quot; &lt;board&gt; · Yoke changelog");
  assert.equal(escaped["twitter:title"], escaped["og:title"]);
  assert.deepEqual(await card("/changelog?item=no-such-entry"), page, "an unknown item gets the page's card");
  const png = readFileSync(new URL("../public/og.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], "the card image is 1200x630");
});

test("page: a D1 failure is a 503, not a broken page", async () => {
  const env = { ...mkEnv(), DB: { prepare: () => ({ all: async () => { throw new Error("D1 down"); } }) } };
  assert.equal((await call(env, "/changelog")).status, 503);
});

test("page: /changelog/ redirects to /changelog, keeping the query; other methods are refused", async () => {
  const env = mkEnv();
  const res = await call(env, "/changelog/?item=abc");
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://yoke.is/changelog?item=abc");
  assert.equal((await call(env, "/changelog", { method: "POST" })).status, 405);
});

test("RSS: one item per entry, linking to it on the page, with an escaped body", async () => {
  const env = mkEnv();
  await post(env, { entries: [entry({ summary: "x < y" })] });
  const res = await call(env, "/changelog/rss.xml");
  assert.equal(res.headers.get("cache-control"), "public, max-age=60");
  const xml = await res.text();
  assert.match(xml, /<title>Pick an agent from your chats<\/title>/);
  assert.match(xml, /<link>https:\/\/yoke.is\/changelog\?item=aaaaaaa-pick-an-agent-from-your-chats<\/link>/);
  assert.match(xml, /<guid isPermaLink="false">yoke-a{40}<\/guid>/);
  assert.match(xml, /<pubDate>Sat, 12 Dec 2026 18:40:00 GMT<\/pubDate>/);
  assert.match(xml, /<category>Feature<\/category>/);
  assert.match(xml, /&lt;p&gt;x &amp;lt; y&lt;\/p&gt;/);
});

test("changelog: the site footer links to it", () => {
  const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(index.slice(index.indexOf("<footer")), /<a href="\/changelog">Changelog<\/a>/);
});

test("changelog: every site header links to it, right after Get Yoke for Mac", async () => {
  const env = mkEnv();
  globalThis.fetch = async () => new Response("<feed></feed>");
  const docs = readdirSync(new URL("../public/docs/", import.meta.url)).filter((f) => f.endsWith(".html")).map((f) => `../public/docs/${f}`);
  const pages = [["/changelog", await (await call(env, "/changelog")).text()],
    ...["../public/index.html", "../public/docs.html", ...docs].map((p) => [p, readFileSync(new URL(p, import.meta.url), "utf8")])];
  for (const [name, html] of pages) {
    const nav = html.match(/<header class="site-header[\s\S]*?<\/header>/)[0];
    assert.match(nav, /class="nav-cta"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Get Yoke for Mac<\/a>\s*<a href="\/changelog">Changelog<\/a>/, name);
  }
});

test("nav: every site header reads Features, Docs, Handbook, Blog, GitHub, Get Yoke for Mac, Changelog, Sign in, Sign up, Open Yoke", async () => {
  const env = mkEnv();
  globalThis.fetch = async () => new Response("<feed></feed>");
  const docs = readdirSync(new URL("../public/docs/", import.meta.url)).filter((f) => f.endsWith(".html")).map((f) => `../public/docs/${f}`);
  const pages = [["/changelog", await (await call(env, "/changelog")).text()],
    ...["../public/index.html", "../public/docs.html", "../public/features.html", "../public/blog.html", "../public/blog/why-im-building-yoke.html", "../public/signup.html", "../public/app-tour.html", ...docs].map((p) => [p, readFileSync(new URL(p, import.meta.url), "utf8")])];
  for (const [name, html] of pages) {
    const nav = html.match(/<nav aria-label="Site">([\s\S]*?)<\/nav>/)[1];
    const links = [...nav.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, "").trim()]);
    assert.deepEqual(links, [
      ["/features", "Features"],
      ["/docs", "Docs"],
      ["/handbook/", "Handbook"],
      ["/blog", "Blog"],
      ["https://github.com/yoke-is", "GitHub"],
      ["https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg", "Get Yoke for Mac"],
      ["/changelog", "Changelog"],
      ["/sign-in#log-in", "Sign in"],
      ["/sign-up", "Sign up"],
      ["https://app.yoke.is/", "Open Yoke"],
    ], name);
  }
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.site-header nav \{[^}]*font-size: \.9375rem;/, "nav text matches the site's small text");
  assert.match(css, /\.site-footer \{[^}]*font-size: \.9375rem;/);
});

test("changelog page: amber 'Change' in the title, no subtitle or email heading, entries open", async () => {
  const env = mkEnv();
  globalThis.fetch = async () => new Response("<feed></feed>");
  await post(env, { entries: [entry()] });
  const html = await (await call(env, "/changelog")).text();
  assert.match(html, /<h1><span class="accent">Change<\/span>log<\/h1>/);
  assert.doesNotMatch(html, /<p>Everything we ship to Yoke, and why\.<\/p>|Get new changes by email/);
  assert.match(html, /<label for="cl-email" class="visually-hidden">/, "the email box keeps an accessible name");
  assert.match(html, /<p class="cl-subscribe-status visually-hidden" role="status" aria-live="polite"><\/p>/, "the live region is in the page, not hidden");
  assert.match(html, /<details open>\s*<summary aria-label="Pick an agent from your chats">Pick an agent from your chats/);
});

// ---- A release's own pictures ----------------------------------------------------------------------------

// The site's own exports, as the assets binding serves them.
const siteAssets = (asked = []) => ({ fetch: async (req) => {
  const { pathname } = new URL(req.url);
  asked.push(pathname);
  try { return new Response(readFileSync(new URL(`../public${pathname}`, import.meta.url))); } catch { return new Response(null, { status: 404 }); }
} });
const withReleases = async (pubs, ASSETS) => {
  const env = { ...mkEnv(), ASSETS };
  releasesFeed(pubs);
  await post(env, { entries: [entry()] });
  return env;
};
const milestoneIn = (html, tag) => html.match(new RegExp(`<li class="cl-milestone" id="${tag}">[\\s\\S]*?\\n      </li>`))[0];
const exported = (tag) => JSON.parse(readFileSync(new URL(`../public/release-visuals/${tag}.json`, import.meta.url), "utf8"));

test("release pictures: each pictured item of a release shows under its heading, picture first, then its words", async () => {
  const env = await withReleases({ "v0.1.37": "2026-12-25T19:45:17Z" }, siteAssets());
  const li = milestoneIn(await (await call(env, "/changelog")).text(), "v0.1.37");
  const items = exported("v0.1.37").sections.flatMap((s) => s.bullets).filter((b) => b.demo);
  assert.equal(items.length, 2);
  assert.deepEqual([...li.matchAll(/<li><a class="cl-shot" href="([^"]+)"/g)].map((m) => m[1]), items.map((b) => b.demo.src));
  assert.match(li, /released<\/p>\s*<ul class="cl-news"><li><a class="cl-shot"[^>]*aria-label="Show larger: The project list[^>]*><img [^>]*loading="lazy"[^>]*><\/a><p>Be in several shared projects at once\./);
  assert.doesNotMatch(li, /Pull request pills/, "an item with no picture is left to the changes below");
});

test("release pictures: a release with no export, no pictures, an unreadable export or only drawings stays a line of text", async () => {
  const site = siteAssets();
  const assets = { fetch: async (req) => {
    if (req.url.endsWith("/v0.1.40.json")) throw new Error("assets down");
    if (req.url.endsWith("/v0.1.39.json")) return new Response("not json");
    return site.fetch(req);
  } };
  const plain = ["v0.1.10", "v0.1.31", "v0.1.33", "v0.1.39", "v0.1.40", "v0.1.99"];
  const pubs = Object.fromEntries([...plain, "v0.1.36"].map((t, i) => [t, `2026-12-20T0${i}:00:00Z`]));
  const env = await withReleases(pubs, assets);
  const res = await call(env, "/changelog"), again = await call(env, "/changelog");
  assert.equal(res.status, 200);
  const html = await again.text();
  const shown = plain.filter((t) => html.includes(`id="${t}"`));
  assert.ok(shown.length >= 4, `releases on the page: ${shown}`);
  for (const t of shown) assert.doesNotMatch(milestoneIn(html, t), /<img|cl-news/, t);
});

test("release pictures: a picture outside the export is dropped, and nothing else in it can add markup", () => {
  const news = new Map([["v1.0.0", picturedItems({ tag: "v1.0.0", sections: [{ title: "A", bullets: [
    { text: "<b>bold</b>", demo: { src: `/release-visuals/${sha("a")}/demo-x.png`, alt: `"><script>`, width: 320, height: 180, feature: `x" onfocus="y` } },
    { text: "elsewhere", demo: { src: "https://elsewhere.test/x.png", alt: "", width: 320, height: 180 } },
  ] }] })]]);
  const li = milestoneIn(renderPage([], [{ tag: "v1.0.0", date: "2026-12-20T00:00:00Z" }], Date.now(), undefined, [], news), "v1.0.0");
  assert.match(li, /<p>&lt;b&gt;bold&lt;\/b&gt;<\/p>/);
  assert.doesNotMatch(li, /<script|elsewhere|onfocus|data-feature/);
});

test("release pictures: every part of a picture is escaped where it is drawn", () => {
  const picture = { src: '/x.png" onload="a', alt: '" onload="b', feature: '" onload="c', width: 320, height: 180 };
  const html = renderPage([], [{ tag: "v1.0.0", date: "2026-12-20T00:00:00Z" }], Date.now(), undefined, [], new Map([["v1.0.0", [{ text: "x", picture }]]]));
  assert.equal(html.match(/&quot; onload=&quot;/g).length, 5);
  assert.doesNotMatch(html, /" onload="/);
});

// v0.1.37's first item and the change it repeats, with changes around it.
const REPEATED = `d39b2324a2e1${"0".repeat(28)}`;
const repeat = { sha: REPEATED, title: "Several projects at once", shippedAt: "2026-12-25T14:58:00Z", categories: ["teams"] };
const around = [
  entry({ sha: sha("b"), title: "Newer than the release", shippedAt: "2026-12-26T01:00:00Z" }),
  entry(repeat),
  entry({ sha: sha("c"), title: "Same section", shippedAt: "2026-12-25T15:58:00Z", categories: ["teams"] }),
];
const inRelease = (html) => milestoneIn(html, "v0.1.37");
const count = (html, text) => html.split(text).length - 1;

test("release pictures: a change a pictured item repeats shows once, folded inside that item", async () => {
  const env = await withReleases({ "v0.1.37": "2026-12-25T19:45:17Z" }, siteAssets());
  await post(env, { entries: around });
  const html = await (await call(env, "/changelog")).text(), slug = "d39b232-several-projects-at-once";
  assert.equal(count(html, `id="${slug}"`), 1);
  assert.match(inRelease(html), new RegExp(`Be in several shared projects at once\\.[^<]*</p><div class="cl-part" id="${slug}"><details>\\s*<summary aria-label="Several projects at once">[\\s\\S]*?<p>Adding an agent is now one click\\.</p>`));
  assert.deepEqual(idsIn(html, "cl-entry").map((s) => s.slice(0, 7)).sort(), ["aaaaaaa", "bbbbbbb", "ccccccc"]);
  assert.match(html, /<h2 id="teams-d39b232">/, "an older link to the heading still finds it");
  assert.match(html, /data-matching="4" data-total="4"/, "it still counts");
  const filtered = await (await call(env, "/changelog?area=teams")).text();
  assert.deepEqual(idsIn(filtered, "cl-entry").map((s) => s.slice(0, 7)).sort(), ["ccccccc", "d39b232"], "a filtered page lists it as an entry");
  assert.match(await (await call(env, "/changelog/rss.xml")).text(), /Several projects at once/);
});

test("release pictures: a section left with no change of its own has no heading", () => {
  const news = new Map([["v0.1.37", picturedItems(exported("v0.1.37"))]]);
  const entries = [{ ...entry(repeat), slug: "d39b232-x" }];
  assert.doesNotMatch(renderPage(entries, [{ tag: "v0.1.37", date: "2026-12-25T19:45:17Z" }], Date.now(), undefined, [], news), /cl-section|class="cl-entry"/);
});

test("release pictures: a repeated change stays an entry when its release or its picture isn't there", async () => {
  const gone = { fetch: async () => new Response(null, { status: 404 }) };
  for (const [pubs, assets] of [[{ "v0.1.37": "2026-12-25T19:45:17Z" }, gone], [{ "v0.1.36": "2026-12-25T13:15:28Z" }, siteAssets()]]) {
    const env = await withReleases(pubs, assets);
    await post(env, { entries: around });
    const html = await (await call(env, "/changelog")).text();
    assert.ok(idsIn(html, "cl-entry").includes("d39b232-several-projects-at-once"));
    assert.doesNotMatch(html, /cl-part/);
  }
});

test("release pictures: a change repeated by a release on another page isn't on its own page, and its link opens the release's", async () => {
  const releases = [{ tag: "v0.1.37", date: "2026-12-25T19:45:17Z" }];
  const others = Array.from({ length: 70 }, (_, k) => ({ ...entry({ sha: k.toString(16).padStart(40, "e") }), slug: `e-${k}`, shippedAt: new Date(Date.UTC(2026, 11, 25, 18, -k)).toISOString() }));
  const entries = [...others, { ...entry(repeat), slug: "d39b232-x" }].sort((a, b) => b.shippedAt.localeCompare(a.shippedAt));
  const show = async (q, ASSETS = siteAssets(), all = entries) => renderPage(all, releases, Date.now(), view(q), [], await loadNews({ ASSETS }, all, releases, view(q)));
  assert.match(inRelease(await show("page=1")), /id="d39b232-x"/);
  assert.doesNotMatch(await show("page=2"), /d39b232-x/);
  const linked = await show("item=d39b232-x");
  assert.match(linked, /data-page="1"/);
  assert.match(inRelease(linked), /id="d39b232-x"/);
  // Its section had no other change, so a link to that heading opens the release's page too.
  assert.match(inRelease(await show("item=teams-d39b232")), /id="d39b232-x"/);
  // With another change left under the heading, the link still opens the heading.
  const kept = [...entries.slice(0, -1), { ...entry({ sha: sha("c"), categories: ["teams"] }), slug: "c-x", shippedAt: "2026-12-25T14:59:00.000Z" }, entries.at(-1)];
  assert.match(await show("item=teams-d39b232", siteAssets(), kept), /data-page="2"[\s\S]*<h2 id="teams-d39b232">/);
  // With the release's pictures unreadable the change is an entry, on its own page.
  const unread = await show("item=d39b232-x", { fetch: async () => new Response(null, { status: 404 }) });
  assert.match(unread, /data-page="2"/);
  assert.ok(idsIn(unread, "cl-entry").includes("d39b232-x"));
});

test("release pictures: every pictured item has its list of changes, and no change is listed twice", () => {
  const tags = readdirSync(new URL("../public/release-visuals/", import.meta.url)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  const items = new Map(tags.map((t) => [t, picturedItems(exported(t)).map((i) => i.id)]));
  const unlisted = [...items].flatMap(([t, ids]) => ids.filter((id) => !changesOf(t, id)).map((id) => `${t} ${id}`));
  assert.deepEqual(unlisted, [], "add these to src/release-changes.js, with the changes that tell of the same feature, or an empty list");
  for (const [t, ids] of items) for (const id of ids) for (const c of changesOf(t, id)) {
    assert.match(c, /^[0-9a-f]{12}$/);
    assert.deepEqual(releaseItemOf(c + "0".repeat(28)), { tag: t, id }, `${c} is listed once`);
  }
});

test("release pictures: only the releases on the page are read, and none on a filtered page", async () => {
  const { entries, releases } = history(120);
  const read = async (q) => { const asked = []; const news = await loadNews({ ASSETS: siteAssets(asked) }, entries, releases, view(q)); return [asked, news.size]; };
  const [asked] = await read("page=2"), onPage = idsIn(renderPage(entries, releases, Date.now(), view("page=2")), "cl-milestone");
  assert.ok(onPage.length > 0 && onPage.length < releases.length);
  assert.deepEqual(asked, onPage.map((t) => `/release-visuals/${t}.json`));
  for (const q of ["type=feature", "area=board"]) assert.deepEqual(await read(q), [[], 0], q);
  assert.ok((await read("item=v0.1.0&type=feature"))[0].includes("/release-visuals/v0.1.0.json"), "a link to one release shows its pictures");
});
