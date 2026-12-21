// Run: node --test test/*.test.mjs. Posting new changelog entries and blog posts to X, against real
// SQLite with the real migrations. X is a fake fetch: no test reaches the real X API.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { d1 } from "./d1.mjs";
import { TOKEN_URL } from "../src/x-oauth.js";
import { postNewToX, accessToken, composePost, xLength, blogPostsFromRss, changelogUrl, changelogPost, CHANGELOG_URL, X_ENDPOINT } from "../src/changelog-x.js";

const MIGRATIONS = ["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql", "0009_signup_release_mail.sql", "0010_x_posts.sql", "0011_x_oauth.sql"];
const SECRETS = { X_CLIENT_ID: "fake-client", X_CLIENT_SECRET: "fake-client-secret", X_REFRESH_TOKEN: "refresh-seed" };

const rss = (posts) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Yoke blog</title>${posts.map((p) => `
    <item>
      <title>${p.title}</title>
      <link>https://yoke.is/blog/${p.slug}</link>
      <guid isPermaLink="true">https://yoke.is/blog/${p.slug}</guid>${p.date ? `
      <pubDate>${p.date}</pubDate>` : ""}
      <description>&lt;img src=&quot;x.webp&quot; alt=&quot;art&quot;&gt;&lt;p&gt;${p.lead}&lt;/p&gt;</description>
    </item>`).join("")}</channel></rss>`;

function setup({ blog = [], enabled = true } = {}) {
  const state = { blog, feedStatus: 200 };
  const env = {
    DB: d1(MIGRATIONS),
    ...SECRETS,
    ...(enabled ? { X_POST_ENABLED: "true" } : {}),
    ASSETS: { fetch: async (req) => (new URL(req.url).pathname === "/blog/rss.xml" && state.feedStatus === 200
      ? new Response(rss(state.blog)) : new Response("missing", { status: state.feedStatus === 200 ? 404 : state.feedStatus })) },
  };
  return { env, state };
}

let n = 0;
function addEntry(env, { title = `Entry ${++n}`, summary = "What changed and why it helps.", backfill = false } = {}) {
  const sha = String(++n).padStart(7, "0").padEnd(40, "a");
  const now = new Date(Date.now() + n).toISOString();
  env.DB.db.prepare("INSERT INTO changelog_entries (sha, slug, pr, shipped_at, title, summary, bullets, change_type, categories, created_at, notified_at) VALUES (?, ?, 1, ?, ?, ?, '[]', 'feature', '[]', ?, ?)")
    .run(sha, `${sha.slice(0, 7)}-entry`, now, title, summary, now, backfill ? now : null);
  return { sha, slug: `${sha.slice(0, 7)}-entry` };
}

// The fake X API. `reply` decides each answer to a post; every post is recorded. Its token endpoint
// rotates like X's: each refresh returns access-N and refresh-N, and only the latest refresh token
// (starting from `auth.valid`) works. `calls.tokens` records each refresh request's form.
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function fakeX(reply = () => Response.json({ data: { id: `post-${Date.now()}` } }, { status: 201 }), auth = { valid: "refresh-seed" }) {
  const calls = [];
  calls.tokens = [];
  let n = 0;
  globalThis.fetch = async (url, init) => {
    if (url === TOKEN_URL) {
      const form = Object.fromEntries(new URLSearchParams(init.body));
      calls.tokens.push({ form, authorization: init.headers.authorization });
      if (auth.fail) return auth.fail();
      if (form.grant_type !== "refresh_token" || form.refresh_token !== auth.valid) return Response.json({ error: "invalid_request", error_description: "Value passed for the token was invalid." }, { status: 400 });
      n++;
      auth.valid = `refresh-${n}`;
      return Response.json({ token_type: "bearer", expires_in: 7200, access_token: `access-${n}`, refresh_token: auth.valid, scope: "tweet.write tweet.read users.read offline.access" });
    }
    assert.equal(url, X_ENDPOINT, "only the X API is called");
    const call = { url, init, text: JSON.parse(init.body).text };
    calls.push(call);
    return reply(call, calls.length);
  };
  return calls;
}

const rows = (env) => env.DB.db.prepare("SELECT kind, key, history, posted_at, post_id, attempts, retry_at FROM x_posts ORDER BY kind, key").all();

test("X: off by default; no database work, no network", async () => {
  const calls = fakeX();
  const noDb = { prepare() { throw new Error("touched the database"); }, batch() { throw new Error("touched the database"); } };
  assert.deepEqual(await postNewToX({ DB: noDb, ...SECRETS }), { skipped: "X posting disabled" });
  assert.deepEqual(await postNewToX({ DB: noDb, ...SECRETS, X_POST_ENABLED: "false" }), { skipped: "X posting disabled" });
  assert.equal(calls.length, 0);
});

// Live posting starts once the X_* secrets exist; until then "true" is a dry run (tested below).
test("X: wrangler.toml ships posting on", async () => {
  const toml = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^X_POST_ENABLED = "true"/m);
});

// A dry run must leave the database exactly as it found it.
const snapshot = (env) => JSON.stringify([rows(env), env.DB.db.prepare("SELECT * FROM x_post_activation").all()]);
function captureLog() {
  const lines = [], real = console.log;
  console.log = (...a) => lines.push(a.join(" "));
  return { lines, restore: () => { console.log = real; } };
}

test("X: dry-run, and live mode missing any key, print the post and write nothing", async () => {
  for (const mode of [{ X_POST_ENABLED: "dry-run" }, { X_POST_ENABLED: "true", X_REFRESH_TOKEN: "" }, { X_POST_ENABLED: "true", X_CLIENT_SECRET: undefined }]) {
    const { env } = setup({ blog: [{ slug: "hello", title: "Hello", lead: "The hook." }] });
    Object.assign(env, mode);
    addEntry(env, { title: "Reply to any message" }); addEntry(env, { title: "Faster board" });
    const calls = fakeX();
    const log = captureLog();
    let r;
    try { r = await postNewToX(env); } finally { log.restore(); }
    assert.equal(calls.length, 0, JSON.stringify(mode));
    assert.equal(snapshot(env), JSON.stringify([[], []]), "nothing recorded, nothing activated");
    assert.deepEqual(r, { dryRun: true, sample: true, texts: [
      "The hook.\n\nhttps://yoke.is/blog/hello", `Just shipped: Reply to any message and Faster board\n\n${CHANGELOG_URL}`] });
    assert.equal(log.lines.length, 2);
    assert.match(log.lines[1], /^X dry run \(sample; the first live run posts none of these\), not posted:\nJust shipped: Reply to any message and Faster board/);
  }
});

test("X: after going live, a dry run prints exactly the next post and changes nothing", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env, { title: "New thing" });
  env.X_POST_ENABLED = "dry-run";
  const before = snapshot(env);
  const log = captureLog();
  let r;
  try { r = await postNewToX(env); } finally { log.restore(); }
  assert.equal(snapshot(env), before);
  assert.equal(calls.length, 0);
  assert.equal(r.texts.length, 1);
  env.X_POST_ENABLED = "true";
  await postNewToX(env);
  assert.deepEqual(calls.map((c) => c.text), r.texts, "the live run posts what the dry run printed");
});

test("X: a dry run before migration 0010_x_posts.sql says so instead of failing", async () => {
  const env = { DB: d1(MIGRATIONS.filter((m) => !m.startsWith("0010_x") && !m.startsWith("0011"))), X_POST_ENABLED: "dry-run", ASSETS: { fetch: async () => new Response(rss([])) } };
  const log = captureLog();
  try { assert.deepEqual(await postNewToX(env), { skipped: "migration 0010_x_posts.sql not applied" }); } finally { log.restore(); }
  assert.match(log.lines[0], /apply migration 0010_x_posts\.sql/);
});

test("X: the first enabled run marks existing entries and blog posts as history and posts none", async () => {
  const { env } = setup({ blog: [{ slug: "old-post", title: "Old post", lead: "Old lead." }] });
  addEntry(env); addEntry(env);
  const calls = fakeX();
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 0);
  const r = rows(env);
  assert.equal(r.length, 3);
  assert.ok(r.every((x) => x.history === 1 && x.posted_at === null));
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 0);
});

test("X: a new changelog entry is posted once as 'Just shipped' with its link; edits never repost", async () => {
  const { env } = setup();
  addEntry(env);
  const calls = fakeX(() => Response.json({ data: { id: "1880000000000000001" } }, { status: 201 }));
  await postNewToX(env);
  const e = addEntry(env, { title: "Reply to any message", summary: "Hover a message and press Reply." });
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].text, `Just shipped: Reply to any message\n\n${changelogUrl(e.slug)}`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.authorization, "Bearer access-1");
  assert.equal(rows(env).find((x) => x.key === e.sha).post_id, "1880000000000000001");

  env.DB.db.prepare("UPDATE changelog_entries SET title = 'Reply to any message (edited)', summary = 'New words' WHERE sha = ?").run(e.sha);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 1);
});

test("X: a new blog post is posted once; editing it doesn't post again", async () => {
  const { env, state } = setup({ blog: [{ slug: "first", title: "First", lead: "One." }] });
  const calls = fakeX();
  await postNewToX(env);
  state.blog = [{ slug: "pulling-together", title: "Why I'm Building Yoke", lead: "Humans &amp;amp; agents, together." }, ...state.blog];
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[0].text, "Humans & agents, together.\n\nhttps://yoke.is/blog/pulling-together");
  state.blog[0].title = "Why I'm Building Yoke, revised";
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 1);
});

test("X: backfilled entries are history even after activation", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env, { backfill: true });
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 0);
});

test("X: one post per run, blog posts before entries; entries go out together, oldest first", async () => {
  const { env, state } = setup();
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env, { title: "Older" }); addEntry(env, { title: "Newer" });
  state.blog = [{ slug: "new", title: "New post", lead: "Lead." }];
  for (let i = 0; i < 4; i++) await postNewToX(env);
  assert.deepEqual(calls.map((c) => c.text.split("\n")[0]), ["Lead.", "Just shipped: Older and Newer"]);
});

test("X: a batch names three entries and counts the rest, links the changelog, and marks every entry posted", async () => {
  const { env } = setup();
  const calls = fakeX(() => Response.json({ data: { id: "77" } }, { status: 201 }));
  await postNewToX(env);
  const shas = ["Reply to any message.", "Board, faster", "Voice notes", "Dark mode", "Fix login"].map((title) => addEntry(env, { title }).sha);
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[0].text, `Just shipped: Reply to any message; Board, faster; Voice notes and 2 more\n\n${CHANGELOG_URL}`);
  assert.deepEqual(shas.map((k) => rows(env).find((x) => x.key === k).post_id), ["77", "77", "77", "77", "77"]);
});

test("X: changelog posts are at least four hours apart; entries that land meanwhile wait and go together", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env, { title: "First" });
  await postNewToX(env);
  addEntry(env, { title: "Second" }); addEntry(env, { title: "Third" });
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 }, "too soon after the last changelog post");
  env.DB.db.prepare("UPDATE x_posts SET posted_at = ? WHERE posted_at IS NOT NULL").run(new Date(Date.now() - 3.9 * 3600e3).toISOString());
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  env.DB.db.prepare("UPDATE x_posts SET posted_at = ? WHERE posted_at IS NOT NULL").run(new Date(Date.now() - 4.1 * 3600e3).toISOString());
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.deepEqual(calls.map((c) => c.text.split("\n")[0]), ["Just shipped: First", "Just shipped: Second and Third"]);
});

test("X: a failed batch retries with the same words and rows; entries that land meanwhile aren't added to it", async () => {
  const { env } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("oops", { status: 503 }) : Response.json({ data: { id: "9" } }, { status: 201 })));
  await postNewToX(env);
  const a = addEntry(env, { title: "A" }), b = addEntry(env, { title: "B" });
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  const c = addEntry(env, { title: "C" });
  fail = false;
  env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[1].text, calls[0].text);
  assert.equal(calls[1].text.split("\n")[0], "Just shipped: A and B");
  assert.ok(rows(env).find((x) => x.key === a.sha).posted_at && rows(env).find((x) => x.key === b.sha).posted_at);
  assert.equal(rows(env).find((x) => x.key === c.sha), undefined, "C waits for the next batch");
});

test("X: a batch waiting out its backoff doesn't hold back newer entries", async () => {
  const { env } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("bad", { status: 400 }) : Response.json({ data: { id: "1" } }, { status: 201 })));
  await postNewToX(env);
  const old = addEntry(env, { title: "Refused" });
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  assert.ok(Date.parse(rows(env).find((x) => x.key === old.sha).retry_at) > Date.now());
  fail = false;
  addEntry(env, { title: "Newer" });
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[1].text.split("\n")[0], "Just shipped: Newer");
  assert.equal(rows(env).find((x) => x.key === old.sha).posted_at, null);
});

test("X: a blog post edited after a failed attempt still retries, with the words it first tried", async () => {
  const { env, state } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("down", { status: 503 }) : Response.json({ data: { id: "5" } }, { status: 201 })));
  await postNewToX(env);
  state.blog = [{ slug: "p", title: "P", lead: "First hook." }];
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  state.blog[0].lead = "Edited hook.";
  env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
  fail = false;
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.deepEqual(calls.map((c) => c.text), ["First hook.\n\nhttps://yoke.is/blog/p", "First hook.\n\nhttps://yoke.is/blog/p"]);
});

test("X: more than 20 waiting entries go out in one batch, and a frozen batch is found behind them", async () => {
  const { env } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("down", { status: 503 }) : Response.json({ data: { id: "3" } }, { status: 201 })));
  await postNewToX(env);
  addEntry(env, { title: "Old A" }); addEntry(env, { title: "Old B" });
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  for (let i = 0; i < 25; i++) addEntry(env, { title: `New ${i}` });
  env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
  fail = false;
  await postNewToX(env);
  assert.equal(calls[1].text.split("\n")[0], "Just shipped: Old A and Old B", "the frozen batch retries first");
  env.DB.db.prepare("UPDATE x_posts SET posted_at = ? WHERE posted_at IS NOT NULL").run(new Date(Date.now() - 5 * 3600e3).toISOString());
  await postNewToX(env);
  assert.equal(calls[2].text.split("\n")[0], "Just shipped: New 0, New 1, New 2 and 22 more");
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM x_posts WHERE posted_at IS NOT NULL").get().n, 27);
});

test("X: a new batch another run holds part of is left alone, not posted in pieces, and keeps its order", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env, { title: "A" });
  const b = addEntry(env, { title: "B" });
  addEntry(env, { title: "C" });
  env.DB.db.prepare("INSERT INTO x_posts (kind, key, text, claimed_at, attempted_at, attempts) VALUES ('changelog', ?1, '', ?2, ?2, 1)").run(b.sha, new Date().toISOString());
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 0);
  assert.deepEqual(rows(env).filter((r) => r.key !== b.sha).map((r) => [r.attempts, r.posted_at]), [[0, null], [0, null]], "A's and C's claims were given back");
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = NULL, attempted_at = NULL, attempts = 0 WHERE key = ?").run(b.sha);
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[0].text.split("\n")[0], "Just shipped: A, B and C");
});

test("X: a frozen batch partly held by another run is left alone too", async () => {
  const { env } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("down", { status: 503 }) : Response.json({ data: { id: "4" } }, { status: 201 })));
  await postNewToX(env);
  const a = addEntry(env, { title: "A" });
  addEntry(env, { title: "B" });
  await postNewToX(env);
  env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = ? WHERE key = ?").run(new Date().toISOString(), a.sha);
  fail = false;
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 1);
  assert.deepEqual(rows(env).map((r) => [r.attempts, r.posted_at]), [[0, null], [0, null]], "B's claim and its attempt were given back (the 503 had refunded the first)");
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = NULL").run();
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[1].text, calls[0].text, "the frozen words");
  assert.equal(rows(env).filter((r) => r.posted_at).length, 2);
});

// Rows of an earlier, failed batch: frozen text, attempted at `at`, due again unless `retry` is later.
function frozenBatch(env, entries, text, { at = new Date(Date.now() - 3600e3).toISOString(), retry = null } = {}) {
  for (const e of entries) {
    env.DB.db.prepare("INSERT INTO x_posts (kind, key, text, attempted_at, attempts, retry_at) VALUES ('changelog', ?, ?, ?, 1, ?)").run(e.sha, text, at, retry);
  }
}

test("X: a partly held frozen batch keeps its turn ahead of a later frozen batch, and both post", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  const first = [addEntry(env), addEntry(env)], second = [addEntry(env)];
  frozenBatch(env, first, "first batch", { at: new Date(Date.now() - 7200e3).toISOString() });
  frozenBatch(env, second, "second batch");
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = ? WHERE key = ?").run(new Date().toISOString(), first[0].sha);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 }, "the first batch is held in part");
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = NULL").run();
  await postNewToX(env); await postNewToX(env);
  assert.deepEqual(calls.map((c) => c.text), ["first batch", "second batch"]);
  assert.equal(rows(env).filter((r) => r.posted_at).length, 3);
});

test("X: a frozen batch is posted whole even when other frozen rows fill the 90-row window ahead of it", async () => {
  const { env } = setup();
  const calls = fakeX(() => Response.json({ data: { id: "8" } }, { status: 201 }));
  await postNewToX(env);
  const waiting = Array.from({ length: 90 }, () => addEntry(env));
  const due = [addEntry(env), addEntry(env)];
  frozenBatch(env, waiting, "waiting", { at: new Date(Date.now() - 7200e3).toISOString(), retry: new Date(Date.now() + 3600e3).toISOString() });
  frozenBatch(env, due, "due");
  env.DB.db.prepare("UPDATE x_posts SET attempted_at = ? WHERE key = ?").run(new Date(Date.now() - 7300e3).toISOString(), due[0].sha);
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.deepEqual(calls.map((c) => c.text), ["due"]);
  assert.ok(due.every((e) => rows(env).find((x) => x.key === e.sha).posted_at), "both rows of the batch, though one sorted past the window");
});

test("X: a batch post fits in 280 however long the titles, naming fewer of them", () => {
  const long = (i) => ({ slug: `s${i}`, title: `${i} ${"word ".repeat(30)}` });
  const t = changelogPost([long(1), long(2), long(3), long(4)]);
  assert.ok(xLength(t.replace(CHANGELOG_URL, "x".repeat(23))) <= 280, t);
  assert.match(t, / and 3 more\n\n/);
  assert.match(changelogPost([long(1), { slug: "b", title: "Short" }]), /^Just shipped: 1 word word .* and Short\n\n/);
  assert.throws(() => changelogPost([]), /no entries/);
});

test("X: a failed post waits for its retry time, then posts the same text once", async () => {
  const { env } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("oops", { status: 503 }) : Response.json({ data: { id: "9" } }, { status: 201 })));
  await postNewToX(env);
  const e = addEntry(env);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  const row = rows(env).find((x) => x.key === e.sha);
  assert.equal(row.posted_at, null);
  assert.ok(Date.parse(row.retry_at) > Date.now());
  fail = false;
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 }, "not before its retry time");
  env.DB.db.prepare("UPDATE x_posts SET retry_at = ? WHERE key = ?").run(new Date(Date.now() - 1000).toISOString(), e.sha);
  env.DB.db.prepare("UPDATE changelog_entries SET title = 'Edited meanwhile' WHERE sha = ?").run(e.sha);
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].text, calls[0].text, "the frozen text is retried, not the edit");
});

test("X: a network error retries; X's duplicate refusal then counts as posted", async () => {
  const { env } = setup();
  const calls = fakeX((_, i) => {
    if (i === 1) throw new Error("timed out");
    return Response.json({ detail: "You are not allowed to create a Tweet with duplicate content." }, { status: 403 });
  });
  await postNewToX(env);
  const e = addEntry(env);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL WHERE key = ?").run(e.sha);
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.ok(rows(env).find((x) => x.key === e.sha).posted_at);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 2);
});

test("X: a post that went out but couldn't be recorded isn't posted again when its lease runs out", async () => {
  const { env } = setup();
  addEntry(env);
  const calls = fakeX();
  await postNewToX(env);
  const e = addEntry(env);
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    if (/SET posted_at = \?3/.test(sql)) throw new Error("D1 down");
    return prepare(sql);
  };
  const log = captureAll();
  try { assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 }); } finally { log.restore(); env.DB.prepare = prepare; }
  assert.equal(calls.length, 1);
  assert.match(log.lines.join("\n"), /recording it failed/);
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = '2000-01-01T00:00:00.000Z' WHERE key = ?").run(e.sha);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 1, "not posted twice");
});

test("X: a failed send whose retry can't be scheduled is held and logged, not retried at once", async () => {
  const { env } = setup();
  addEntry(env);
  const calls = fakeX(() => new Response("down", { status: 503 }));
  await postNewToX(env);
  const e = addEntry(env);
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => (/SET claimed_at = NULL, retry_at/.test(sql) ? { bind: () => ({ run: async () => { throw new Error("D1 down"); } }) } : prepare(sql));
  const log = captureAll();
  try { assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 }); } finally { log.restore(); env.DB.prepare = prepare; }
  assert.match(log.lines.join("\n"), /couldn't schedule the retry/);
  env.DB.db.prepare("UPDATE x_posts SET claimed_at = '2000-01-01T00:00:00.000Z' WHERE key = ?").run(e.sha);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 1);
});

test("X: a rate limit waits until X's reset time", async () => {
  const { env } = setup();
  const reset = Math.floor(Date.now() / 1000) + 3600;
  fakeX(() => new Response("{}", { status: 429, headers: { "x-rate-limit-reset": String(reset) } }));
  await postNewToX(env);
  const e = addEntry(env);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  assert.ok(Math.abs(Date.parse(rows(env).find((x) => x.key === e.sha).retry_at) - reset * 1000) < 2000);
});

test("X: an item another run has claimed is not posted again", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  const e = addEntry(env);
  env.DB.db.prepare("INSERT INTO x_posts (kind, key, text, claimed_at, attempts) VALUES ('changelog', ?, 'frozen', ?, 1)").run(e.sha, new Date().toISOString());
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 0);
});

test("X: a claim whose lease expired is taken again and posted", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  const e = addEntry(env);
  env.DB.db.prepare("INSERT INTO x_posts (kind, key, text, claimed_at, attempts) VALUES ('changelog', ?, 'frozen text', ?, 1)")
    .run(e.sha, new Date(Date.now() - 16 * 60 * 1000).toISOString());
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.deepEqual(calls.map((c) => c.text), ["frozen text"]);
});

test("X: rejected credentials wait one run (not the growing backoff), then retry", async () => {
  for (const [status, body] of [[401, "{}"], [403, '{"type":"https://api.x.com/2/problems/unsupported-authentication"}']]) {
    const { env } = setup();
    fakeX(() => new Response(body, { status }));
    await postNewToX(env);
    const e = addEntry(env);
    env.DB.db.prepare("INSERT INTO x_posts (kind, key, text, attempts) VALUES ('changelog', ?, 'frozen', 5)").run(e.sha);
    assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
    const wait = Date.parse(rows(env).find((x) => x.key === e.sha).retry_at) - Date.now();
    assert.ok(wait > 15 * 60 * 1000 && wait <= 20 * 60 * 1000, `status ${status}: ${wait} ms`);
  }
});

test("X: an item that keeps failing stops after 8 attempts and doesn't block newer ones", async () => {
  const { env } = setup();
  let fail = true;
  const calls = fakeX(() => (fail ? new Response("bad", { status: 400 }) : Response.json({ data: { id: "1" } }, { status: 201 })));
  await postNewToX(env);
  const bad = addEntry(env, { title: "Bad" });
  for (let i = 0; i < 10; i++) {
    env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
    await postNewToX(env);
  }
  assert.equal(calls.length, 8);
  fail = false;
  addEntry(env, { title: "Good" });
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls.at(-1).text.split("\n")[0], "Just shipped: Good");
  assert.equal(rows(env).find((x) => x.key === bad.sha).posted_at, null);
});

test("X: outages, credentials and rate limits don't use up an item's attempts", async () => {
  const { env, state } = setup();
  const answers = [() => { throw new Error("timed out"); }, () => new Response("down", { status: 503 }),
    () => new Response("{}", { status: 401 }), () => new Response("{}", { status: 429 })];
  let i = 0;
  const calls = fakeX(() => (i < 20 ? answers[i++ % answers.length]() : Response.json({ data: { id: "7" } }, { status: 201 })));
  await postNewToX(env);
  const e = addEntry(env);
  state.blog = [{ slug: "new", title: "New", lead: "L." }];
  for (let k = 0; k < 20; k++) {
    env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
    await postNewToX(env);
  }
  assert.equal(calls.length, 20);
  assert.ok(rows(env).every((x) => x.attempts === 0 && x.posted_at === null), JSON.stringify(rows(env)));
  for (let k = 0; k < 2; k++) {
    env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
    await postNewToX(env);
  }
  assert.ok(rows(env).filter((x) => x.history === 0).every((x) => x.posted_at), "both still post afterwards");
  assert.ok(rows(env).find((x) => x.key === e.sha).posted_at);
});

test("X: a 403 counts toward the item's cap (1) unless its problem type is about the app or account (0)", async () => {
  const problem = (type, detail) => JSON.stringify({ type: `https://api.x.com/2/problems/${type}`, detail });
  for (const [detail, counted] of [
    ['{"detail":"This request looks like it might be automated."}', 1],
    [problem("about-blank", "You do not have permission to reply to this conversation."), 1],
    [problem("unsupported-authentication", "Your client app is not configured with the appropriate oauth1 app permissions for this endpoint."), 0],
    [problem("client-forbidden", "Your app is not attached to a Project."), 0],
    [problem("usage-capped", "Usage cap exceeded."), 0],
    ['{"type":"https://api.twitter.com/2/problems/oauth1-permissions","detail":"read-only app"}', 0],
    [problem("not-authorized-for-resource", "Not authorized."), 1],
    ["<html>Forbidden</html>", 1],
    ["null", 1],
    ['{"type":"https://api.twitter.com/2/problems/oauth1-permissions/"}', 0],
  ]) {
    const { env } = setup();
    fakeX(() => new Response(detail, { status: 403 }));
    await postNewToX(env);
    const e = addEntry(env);
    await postNewToX(env);
    assert.equal(rows(env).find((x) => x.key === e.sha).attempts, counted, detail);
  }
});

test("X: refused and refunded failures mixed: the cap counts only refusals", async () => {
  const { env } = setup();
  let i = 0;
  const calls = fakeX(() => (++i % 2 ? new Response("bad", { status: 400 }) : new Response("down", { status: 503 })));
  await postNewToX(env);
  addEntry(env);
  for (let k = 0; k < 20; k++) {
    env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
    await postNewToX(env);
  }
  assert.equal(calls.filter((_, j) => j % 2 === 0).length, 8, "8 refusals");
  assert.equal(calls.length, 15, "the 503s between them didn't count");
});

test("X: blog posts with the same date go out oldest (lowest in the feed) first", async () => {
  const { env, state } = setup();
  const calls = fakeX();
  await postNewToX(env);
  const date = "Tue, 15 Dec 2026 00:00:00 GMT";
  state.blog = [{ slug: "later", title: "Later", lead: "L.", date }, { slug: "earlier", title: "Earlier", lead: "L.", date }];
  await postNewToX(env); await postNewToX(env);
  assert.deepEqual(calls.map((c) => c.text.split("\n").at(-1)), ["https://yoke.is/blog/earlier", "https://yoke.is/blog/later"]);
});

test("X: a blog post refused 8 times is left unposted", async () => {
  const { env, state } = setup();
  const calls = fakeX(() => new Response("bad", { status: 400 }));
  await postNewToX(env);
  state.blog = [{ slug: "bad", title: "Bad", lead: "L." }];
  for (let k = 0; k < 10; k++) {
    env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
    await postNewToX(env);
  }
  assert.equal(calls.length, 8);
});

test("X: after activation, an unreadable blog feed still lets changelog entries post", async () => {
  const { env, state } = setup();
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env, { title: "Still posts" });
  state.feedStatus = 500;
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls[0].text.split("\n")[0], "Just shipped: Still posts");
});

test("X: new blog posts go out oldest first", async () => {
  const { env, state } = setup();
  const calls = fakeX();
  await postNewToX(env);
  // Feed order is not trusted: pubDate decides.
  state.blog = [{ slug: "a", title: "First", lead: "L.", date: "Mon, 14 Dec 2026 00:00:00 GMT" }, { slug: "b", title: "Second", lead: "L.", date: "Tue, 15 Dec 2026 00:00:00 GMT" }];
  await postNewToX(env); await postNewToX(env);
  assert.deepEqual(calls.map((c) => c.text.split("\n").at(-1)), ["https://yoke.is/blog/a", "https://yoke.is/blog/b"]);
});

test("X: an unreadable blog feed stops the run before history is marked", async () => {
  const { env, state } = setup({ blog: [{ slug: "old", title: "Old", lead: "L." }] });
  addEntry(env);
  const calls = fakeX();
  state.feedStatus = 500;
  await assert.rejects(postNewToX(env), /blog feed returned 500/);
  assert.equal(rows(env).length, 0);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM x_post_activation").get().n, 0);
  state.feedStatus = 200;
  await postNewToX(env);
  assert.equal(calls.length, 0, "the old post is history, not new");
});

const tokens = (env) => env.DB.db.prepare("SELECT * FROM x_oauth").all();
// Every console line a run writes, to check that no token ever reaches the logs.
function captureAll() {
  const lines = [], real = { log: console.log, error: console.error };
  console.log = (...a) => lines.push(a.join(" "));
  console.error = (...a) => lines.push(a.join(" "));
  return { lines, restore: () => Object.assign(console, real) };
}

test("X: the first post refreshes with the secret's token (Basic client auth) and saves the rotated one", async () => {
  const { env } = setup();
  const calls = fakeX();
  await postNewToX(env);
  assert.equal(calls.tokens.length, 0, "nothing to post, so no sign-in");
  addEntry(env);
  assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
  assert.equal(calls.tokens.length, 1);
  assert.deepEqual(calls.tokens[0].form, { grant_type: "refresh_token", refresh_token: "refresh-seed", client_id: "fake-client" });
  assert.equal(calls.tokens[0].authorization, `Basic ${btoa("fake-client:fake-client-secret")}`);
  const [t] = tokens(env);
  assert.equal(t.refresh_token, "refresh-1");
  assert.equal(t.access_token, "access-1");
  assert.ok(Math.abs(Date.parse(t.access_expires_at) - (Date.now() + 7200e3)) < 5000);
  assert.match(t.seed, /^[0-9a-f]{64}$/);
  assert.notEqual(t.seed, "refresh-seed");
});

test("X: the access token is reused until near expiry, then the saved (rotated) refresh token is used", async () => {
  const { env } = setup();
  const calls = fakeX();
  assert.equal(await accessToken(env), "access-1");
  assert.equal(await accessToken(env, Date.now() + 100 * 60e3), "access-1", "still 20 minutes left");
  assert.equal(calls.tokens.length, 1);
  assert.equal(await accessToken(env, Date.now() + 116 * 60e3), "access-2", "under 5 minutes left: refreshed");
  assert.equal(calls.tokens[1].form.refresh_token, "refresh-1", "the rotated token, not the secret");
  assert.equal(tokens(env)[0].refresh_token, "refresh-2");
});

test("X: a new X_REFRESH_TOKEN secret (a fresh authorization) replaces the saved tokens", async () => {
  const { env } = setup();
  const auth = { valid: "refresh-seed" };
  const calls = fakeX(undefined, auth);
  await accessToken(env);
  env.X_REFRESH_TOKEN = auth.valid = "re-authorized";
  assert.equal(await accessToken(env), "access-2", "the cached access token belonged to the old authorization");
  assert.equal(calls.tokens[1].form.refresh_token, "re-authorized");
  assert.equal(tokens(env).length, 1);
  assert.equal(tokens(env)[0].refresh_token, "refresh-2");
});

test("X: a refused refresh posts nothing, claims nothing, and logs no token", async () => {
  const { env } = setup();
  const calls = fakeX(undefined, { valid: "something-else" });
  await postNewToX(env);
  addEntry(env);
  const log = captureAll();
  let r;
  try { r = await postNewToX(env); } finally { log.restore(); }
  assert.deepEqual(r, { posted: 0, failed: 0, signIn: "failed" });
  assert.equal(calls.length, 0);
  assert.ok(rows(env).every((x) => x.history === 1 || x.attempts === 0), "no claim, no attempt");
  assert.match(log.lines.join("\n"), /X sign-in failed; nothing posted this run: X token request failed: 400 invalid_request/);
  assert.doesNotMatch(log.lines.join("\n"), /refresh-seed|something-else|fake-client-secret|Value passed/);
});

test("X: a run that loses a refresh race uses the access token the winner saved", async () => {
  const { env } = setup();
  const auth = { valid: "refresh-seed" };
  fakeX(undefined, auth);
  await accessToken(env);
  // Expire the cache, then let "another run" rotate past the token this run will use.
  env.DB.db.prepare("UPDATE x_oauth SET access_expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
  const stale = tokens(env)[0].refresh_token;
  const realFetch2 = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === TOKEN_URL && new URLSearchParams(init.body).get("refresh_token") === stale) {
      env.DB.db.prepare("UPDATE x_oauth SET refresh_token = 'refresh-winner', access_token = 'access-winner', access_expires_at = ?")
        .run(new Date(Date.now() + 3600e3).toISOString());
      return Response.json({ error: "invalid_request" }, { status: 400 });
    }
    return realFetch2(url, init);
  };
  assert.equal(await accessToken(env), "access-winner");
  assert.equal(tokens(env)[0].refresh_token, "refresh-winner", "the winner's token is kept");
});

test("X: a save that loses to another run's save keeps the winner's tokens and uses its access token", async () => {
  const { env } = setup();
  const auth = { valid: "refresh-seed" };
  const calls = fakeX(undefined, auth);
  await accessToken(env);
  env.DB.db.prepare("UPDATE x_oauth SET access_expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
  const realFetch2 = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const res = await realFetch2(url, init);
    // The other run saves its rotation while this run's refresh is in flight.
    env.DB.db.prepare("UPDATE x_oauth SET refresh_token = 'refresh-winner', access_token = 'access-winner', access_expires_at = ?")
      .run(new Date(Date.now() + 3600e3).toISOString());
    return res;
  };
  assert.equal(await accessToken(env), "access-winner");
  assert.equal(calls.tokens.length, 2);
  assert.equal(tokens(env)[0].refresh_token, "refresh-winner");
});

test("X: two first runs saving at once: the second keeps the first's row and raises no alarm", async () => {
  const { env } = setup();
  fakeX();
  const realFetch2 = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const res = await realFetch2(url, init);
    // The other run, from the same authorization, saves first (with an access token already spent).
    env.DB.db.prepare("INSERT INTO x_oauth (id, seed, refresh_token, access_token, access_expires_at, updated_at) VALUES (1, ?, 'refresh-first', NULL, NULL, ?)")
      .run(createHash("sha256").update("refresh-seed").digest("hex"), new Date().toISOString());
    return res;
  };
  const log = captureAll();
  let t;
  try { t = await accessToken(env); } finally { log.restore(); }
  assert.equal(t, "access-1", "its own access token, as the winner's isn't fresh");
  assert.equal(tokens(env)[0].refresh_token, "refresh-first", "the first save stands");
  assert.deepEqual(log.lines, []);
});

test("X: a save lost to a row from another authorization is logged", async () => {
  const { env } = setup();
  fakeX();
  await accessToken(env);
  env.DB.db.prepare("UPDATE x_oauth SET access_expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
  const realFetch2 = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const res = await realFetch2(url, init);
    // A fresh authorization's row lands while this run's refresh is in flight.
    env.DB.db.prepare("UPDATE x_oauth SET seed = 'another-authorization', refresh_token = 'theirs'").run();
    return res;
  };
  const log = captureAll();
  try { assert.equal(await accessToken(env), "access-2"); } finally { log.restore(); }
  assert.deepEqual(log.lines, ["X sign-in: couldn't save the rotated refresh token; if posting stops, run tools/x-authorize.mjs again"]);
  assert.equal(tokens(env)[0].refresh_token, "theirs");
});

test("X: a rotated token that can't be saved is logged (never shown) and the run still posts", async () => {
  const { env } = setup();
  fakeX();
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => (/^(INSERT INTO|UPDATE) x_oauth/.test(sql) ? { bind: () => ({ run: async () => { throw new Error("D1 write failed"); } }) } : prepare(sql));
  const log = captureAll();
  let t;
  try { t = await accessToken(env); } finally { log.restore(); }
  assert.equal(t, "access-1");
  assert.match(log.lines.join("\n"), /couldn't save the rotated refresh token; if posting stops, run tools\/x-authorize.mjs again: D1 write failed/);
  assert.doesNotMatch(log.lines.join("\n"), /refresh-1|access-1|refresh-seed/);
});

test("X: a refresh answer without a new refresh token keeps the old one; a missing expiry means two hours", async () => {
  const { env } = setup();
  globalThis.fetch = async (url) => (url === TOKEN_URL ? Response.json({ access_token: "only-access" }) : assert.fail(url));
  assert.equal(await accessToken(env), "only-access");
  const [t] = tokens(env);
  assert.equal(t.refresh_token, "refresh-seed");
  assert.ok(Math.abs(Date.parse(t.access_expires_at) - (Date.now() + 7200e3)) < 5000);
});

test("X: live without migration 0011 is a sign-in failure, not a crash", async () => {
  const { env } = setup();
  env.DB = d1(MIGRATIONS.filter((m) => !m.startsWith("0011")));
  const calls = fakeX();
  await postNewToX(env);
  addEntry(env);
  const log = captureAll();
  try { assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0, signIn: "failed" }); } finally { log.restore(); }
  assert.equal(calls.length, 0);
  assert.match(log.lines.join("\n"), /X sign-in failed; nothing posted this run: .*no such table: x_oauth/);
});

test("X: a 401 leaves alone an access token another run refreshed meanwhile", async () => {
  const { env } = setup();
  fakeX(() => {
    env.DB.db.prepare("UPDATE x_oauth SET access_token = 'access-other'").run();
    return new Response("{}", { status: 401 });
  });
  await postNewToX(env);
  addEntry(env);
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
  assert.equal(tokens(env)[0].access_token, "access-other");
});

test("X: a 401 drops the cached access token so the next run refreshes; a 402 (no credits) waits a run without using up attempts", async () => {
  for (const status of [401, 402]) {
    const { env } = setup();
    let fail = true;
    const calls = fakeX(() => (fail ? new Response("{}", { status }) : Response.json({ data: { id: "1" } }, { status: 201 })));
    await postNewToX(env);
    const e = addEntry(env);
    assert.deepEqual(await postNewToX(env), { posted: 0, failed: 1 });
    assert.equal(rows(env).find((x) => x.key === e.sha).attempts, 0, String(status));
    assert.equal(tokens(env)[0].access_token, status === 401 ? null : "access-1");
    fail = false;
    env.DB.db.prepare("UPDATE x_posts SET retry_at = NULL").run();
    assert.deepEqual(await postNewToX(env), { posted: 1, failed: 0 });
    assert.equal(calls.tokens.length, status === 401 ? 2 : 1, String(status));
  }
});

test("X: posts fit in 280 weighted characters, counting the link as 23", () => {
  const url = "https://yoke.is/changelog?item=abcdef1-a-very-long-slug-that-is-longer-than-twenty-three";
  const weighted = (t) => xLength(t.replace(url, "x".repeat(23)));
  for (const [head, body] of [["Short", "x".repeat(1000)], ["word ".repeat(80), "body"], ["界".repeat(200), "界".repeat(200)]]) {
    const t = composePost(head, body, url);
    assert.ok(weighted(t) <= 280, `${weighted(t)} > 280`);
    assert.ok(t.endsWith(`\n\n${url}`));
  }
  assert.equal(xLength("界a"), 3);
});

test("X: the blog feed parser reads the real committed feed", async () => {
  const posts = blogPostsFromRss(await readFile(new URL("../public/blog/rss.xml", import.meta.url), "utf8"));
  assert.ok(posts.length >= 1);
  assert.deepEqual(posts.find((p) => p.url === "https://yoke.is/blog/why-im-building-yoke")?.title, "Why I'm Building Yoke");
  assert.match(posts.find((p) => p.url === "https://yoke.is/blog/why-im-building-yoke").summary, /^Everyone building with agents/);
  for (const p of posts) assert.ok(p.summary && !p.summary.includes("<") && !/&(amp|lt|gt|quot);/.test(p.summary), p.url);
});

test("X: the 15-minute changelog cron calls the hook", async () => {
  const src = await readFile(new URL("../src/worker.js", import.meta.url), "utf8");
  const changelogCron = src.slice(src.indexOf("async scheduled("));
  assert.match(changelogCron, /sendReleases\(env\)[\s\S]*postNewToX\(env\)/);
});
