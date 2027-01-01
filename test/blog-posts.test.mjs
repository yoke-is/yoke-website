// Run: node --test test/*.test.mjs. Blog posts kept in the database, through the Worker and the 15-minute
// jobs: real SQLite with the real migrations, the real files in public/, and Resend, X and LinkedIn faked.
import { test, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { markdown } from "../tools/blog.mjs";
import { WINDOW_MS, createPost, publishPost, publishedPosts, saveRevision, unpublishPost } from "../src/blog-posts.js";
import { sendNewPosts } from "../src/blog-mail.js";
import { X_ENDPOINT, postNewToX } from "../src/changelog-x.js";
import { POSTS_URL, postNewToLinkedIn } from "../src/changelog-linkedin.js";
import { d1 } from "./d1.mjs";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; mock.timers.reset(); });

const PUBLIC = new URL("../public/", import.meta.url);
const read = (p) => readFileSync(new URL(p, PUBLIC), "utf8");
const FILE_POST = "why-im-building-yoke";
const LISTS = { "/blog": "blog.html", "/blog/rss.xml": "blog/rss.xml", "/blog/posts.json": "blog/posts.json" };
const MIGRATIONS = ["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql", "0009_signup_release_mail.sql",
  "0010_blog_mail.sql", "0010_x_posts.sql", "0011_x_oauth.sql", "0012_linkedin.sql", "0030_posts.sql"];

function mkEnv() {
  return {
    DB: d1(MIGRATIONS),
    ASSETS: { fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const file = [path, `${path}.html`].map((p) => new URL(`.${p}`, PUBLIC)).find((f) => /\.\w+$/.test(f.pathname) && existsSync(f));
      return file ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
    } },
    IP_SALT: "salt", RESEND_API_KEY: "re_test", BLOG_MAIL_ENABLED: "true", X_POST_ENABLED: "true", LINKEDIN_POST_ENABLED: "true",
    X_CLIENT_ID: "x", X_CLIENT_SECRET: "x", X_REFRESH_TOKEN: "x", LINKEDIN_CLIENT_ID: "l", LINKEDIN_CLIENT_SECRET: "l", LINKEDIN_REFRESH_TOKEN: "l", LINKEDIN_ORG_ID: "1",
  };
}
const get = (env, path, init) => worker.fetch(new Request(`https://yoke.is${path}`, init), env, {});
const page = async (env, path) => { const res = await get(env, path); return { status: res.status, text: await res.text() }; };

const ANA = { githubId: 101 };
const draft = (o = {}) => ({
  slug: "made-up-post", type: "article", format: "post", category: "Engineering", title: "A made-up post", description: "What a made-up post says.",
  body: "First words.", author_github_id: 101, author: "Ana Example", role: "Engineer", ...o,
});
const refused = (code) => (err) => { assert.equal(err.code, code, err.message); return true; };
const clock = (at) => mock.timers.enable({ apis: ["Date"], now: Date.parse(at) });

// Everything the 15-minute jobs send: [channel, text] in order.
function outbox() {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (/token/i.test(url)) return Response.json({ access_token: "a", refresh_token: "b", expires_in: 7200 });
    const body = JSON.parse(init.body);
    if (url === X_ENDPOINT) sent.push(["x", body.text]);
    else if (url === POSTS_URL) sent.push(["linkedin", body.content.article.source]);
    else for (const m of body) sent.push(["email", m.subject]);
    return Response.json({ data: { id: "1" } }, { status: url === X_ENDPOINT || url === POSTS_URL ? 201 : 200 });
  };
  return sent;
}
const jobs = async (env) => { await sendNewPosts(env); await postNewToX(env); await postNewToLinkedIn(env); };
const reader = (env) => env.DB.db.prepare("INSERT INTO changelog_subscribers (email, status, token, ip_hash, confirm_sent_at, created_at, changelog, blog) VALUES ('reader@example.com', 'confirmed', 'tok', 'h', '2026-01-01', '2026-01-01', 'none', 'on')").run();

test("blog: with nothing in the database, every blog URL answers with the deployed file, byte for byte", async () => {
  const env = mkEnv();
  for (const [path, file] of Object.entries({ ...LISTS, [`/blog/${FILE_POST}`]: `blog/${FILE_POST}.html` })) {
    assert.deepEqual(await page(env, path), { status: 200, text: read(file) }, path);
  }
  assert.equal((await get(env, "/blog/no-such-post")).status, 404);
});

test("blog: every page and list carries the site's headers from public/_headers", async () => {
  clock("2026-12-20T18:00:00Z");
  const env = mkEnv();
  const { id } = await createPost(env, draft(), ANA);
  await publishPost(env, { id, revision: 1, githubId: 101 });
  const rules = [...read("_headers").split(/^# /m)[0].matchAll(/^ {2}([\w-]+): (.*)$/gm)].map((m) => [m[1], m[2]]);
  assert.ok(rules.length >= 4);
  for (const path of [...Object.keys(LISTS), `/blog/${FILE_POST}`, "/blog/made-up-post", "/blog/no-such-post"]) {
    const { headers } = await get(env, path);
    for (const [name, value] of rules) assert.equal(headers.get(name), value, `${path} ${name}`);
    assert.equal(headers.get("cache-control"), "public, max-age=0, must-revalidate, no-transform", path);
  }
  assert.equal((await get(env, "/blog/made-up-post")).headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(await (await get(env, "/blog/made-up-post", { method: "HEAD" })).text(), "");
});

test("blog: a published post's page is up at once; lists, feed, email, X and LinkedIn wait for its window", async () => {
  clock("2026-12-20T18:00:00Z");
  const env = mkEnv();
  const sent = outbox();
  reader(env);
  await jobs(env);
  assert.deepEqual(sent, [], "the post already live is history");

  const { id } = await createPost(env, draft(), ANA);
  assert.equal((await get(env, "/blog/made-up-post")).status, 404, "a draft has no page");
  await publishPost(env, { id, revision: 1, githubId: 101 });
  const live = await page(env, "/blog/made-up-post");
  assert.equal(live.status, 200);
  assert.match(live.text, /<h1>A made-up post<\/h1>[\s\S]*Ana Example<\/span> · Engineer · <time datetime="2026-12-20">December 20, 2026<[\s\S]*<p>First words\.<\/p>/);
  assert.match(live.text, /<p class="blog-kind"><a href="\/blog\?category=engineering">Engineering<\/a> · <a href="\/blog\?type=article">Article<\/a><\/p>/);
  assert.match(live.text, /og:image" content="https:\/\/yoke\.is\/og\.png"/);
  const slashed = await get(env, "/blog/made-up-post/");
  assert.deepEqual([slashed.status, slashed.headers.get("location")], [307, "/blog/made-up-post"]);

  mock.timers.tick(WINDOW_MS - 1);
  await jobs(env);
  assert.deepEqual(sent, []);
  for (const [path, file] of Object.entries(LISTS)) assert.equal((await page(env, path)).text, read(file), `${path} inside the window`);

  mock.timers.tick(1);
  for (const path of Object.keys(LISTS)) {
    const { text } = await page(env, path);
    assert.ok(text.indexOf("made-up-post") > 0 && text.indexOf("made-up-post") < text.indexOf(FILE_POST), `${path} lists it first`);
  }
  assert.match((await page(env, "/blog/rss.xml")).text, /<pubDate>Sun, 20 Dec 2026 18:00:00 GMT<\/pubDate>/);
  await jobs(env);
  assert.deepEqual(sent, [["email", "New on the Yoke blog: A made-up post"], ["x", "What a made-up post says.\n\nhttps://yoke.is/blog/made-up-post"], ["linkedin", "https://yoke.is/blog/made-up-post"]]);
  mock.timers.tick(15 * 60 * 1000);
  await jobs(env);
  assert.equal(sent.length, 3, "once each");
});

test("blog: readers keep the published revision until a later one is published, which keeps the date and place", async () => {
  clock("2026-12-20T18:00:00Z");
  const env = mkEnv();
  const sent = outbox();
  reader(env);
  await jobs(env);
  const { id } = await createPost(env, draft({ format: "live-log", body: "## December 20\n\nDay one." }), ANA);
  await publishPost(env, { id, revision: 1, githubId: 101 });
  mock.timers.tick(WINDOW_MS);
  await jobs(env);
  assert.equal(sent.length, 3);

  mock.timers.tick(3 * 24 * 60 * 60 * 1000);
  const before = await Promise.all(["/blog/made-up-post", ...Object.keys(LISTS)].map((p) => page(env, p)));
  const next = draft({ format: "live-log", title: "Renamed", category: "Scaling", author: "Bo Example", image: "/changelog-art/pulling-together.webp", image_alt: "A cart.", body: "## December 23\n\nDay four.\n\n## December 20\n\nDay one." });
  assert.deepEqual(await saveRevision(env, { id, base: 1, fields: next, by: { agentToken: "token-1" } }), { id, revision: 2 });
  assert.deepEqual(await Promise.all(["/blog/made-up-post", ...Object.keys(LISTS)].map((p) => page(env, p))), before, "a save changes nothing readers see");

  await publishPost(env, { id, revision: 2, githubId: 102 });
  const { text } = await page(env, "/blog/made-up-post");
  assert.match(text, /<h1>Renamed<\/h1>[\s\S]*Bo Example[\s\S]*datetime="2026-12-20"[\s\S]*<summary>2 entries, newest first<[\s\S]*<h2 class="blog-entry" id="december-23">[\s\S]*<h2 class="blog-entry" id="december-20">/);
  assert.match(text, /og:image" content="https:\/\/yoke\.is\/changelog-art\/pulling-together\.jpg"[\s\S]*class="blog-hero"[^>]*width="1672" height="941"/);
  for (const path of Object.keys(LISTS)) assert.match((await page(env, path)).text, /Renamed/, `${path} never drops it`);
  await jobs(env);
  assert.equal(sent.length, 3, "a new revision is never sent");
});

test("blog: /blog?type=&category= shows the posts that match, whether kept as files or in the database", async () => {
  clock("2026-12-20T18:00:00Z");
  const env = mkEnv();
  const slugs = async (path) => [...(await page(env, path)).text.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
  for (const o of [{ slug: "log", format: "live-log", category: "Scaling", body: "## December 20\n\nDay one." }, { slug: "quick", type: "short", category: "Field notes" }]) {
    const { id } = await createPost(env, draft(o), ANA);
    await publishPost(env, { id, revision: 1, githubId: 101 });
  }
  assert.deepEqual(await slugs("/blog?category=scaling"), [], "not before its window passes");
  assert.doesNotMatch((await page(env, "/blog")).text, /blog-filters/, "nor its category");
  mock.timers.tick(WINDOW_MS);
  assert.deepEqual(await slugs("/blog?category=scaling"), ["log"]);
  assert.match((await page(env, "/blog")).text, /Newest entry: December 20</);
  assert.deepEqual(await slugs("/blog?type=article"), ["log", FILE_POST]);
  assert.deepEqual(await slugs("/blog?type=short&category=field-notes"), ["quick"]);
});

test("blog: unpublishing inside the window sends nothing, and publishing again sends once in all", async () => {
  clock("2026-12-20T18:00:00Z");
  const env = mkEnv();
  const sent = outbox();
  reader(env);
  await jobs(env);
  const { id } = await createPost(env, draft(), ANA);
  await publishPost(env, { id, revision: 1, githubId: 101 });
  await unpublishPost(env, { id, githubId: 101 });
  mock.timers.tick(2 * WINDOW_MS);
  await jobs(env);
  assert.deepEqual(sent, []);
  assert.equal((await get(env, "/blog/made-up-post")).status, 404);

  mock.timers.tick(20 * 24 * 60 * 60 * 1000);
  await publishPost(env, { id, revision: 1, githubId: 101 });
  await jobs(env);
  assert.deepEqual(sent, [], "a new window");
  mock.timers.tick(WINDOW_MS);
  await jobs(env);
  assert.equal(sent.length, 3);
  assert.match((await page(env, "/blog/made-up-post")).text, /datetime="2027-01-09"/, "dated when it was published");

  await unpublishPost(env, { id, githubId: 101 });
  for (const [path, file] of Object.entries(LISTS)) assert.equal((await page(env, path)).text, read(file), `${path} drops it`);
  await publishPost(env, { id, revision: 1, githubId: 101 });
  mock.timers.tick(WINDOW_MS);
  await jobs(env);
  assert.equal(sent.length, 3, "no channel gets the same address twice");
});

test("blog: an address is one post's forever: unique, never a file's or an emailed one, frozen once published", async () => {
  clock("2026-12-20T18:00:00Z");
  const env = mkEnv();
  const { id } = await createPost(env, draft(), ANA);
  env.DB.db.prepare("INSERT INTO blog_posts (slug, title, first_seen_at) VALUES ('taken-down', 'Old', '')").run();
  for (const slug of ["made-up-post", FILE_POST, "taken-down"]) {
    await assert.rejects(createPost(env, draft({ slug }), ANA), refused("slug_taken"), slug);
  }
  for (const slug of ["Bad", "a--b", "-a", "a/b", "", undefined, "x".repeat(81)]) await assert.rejects(createPost(env, draft({ slug }), ANA), refused("bad_slug"), String(slug));
  const other = await createPost(env, draft({ slug: "other" }), ANA);
  await assert.rejects(saveRevision(env, { id: other.id, base: 1, fields: draft(), by: ANA }), refused("slug_taken"));
  assert.equal(env.DB.db.prepare("SELECT count(*) n FROM post_revisions WHERE post_id = ?").get(other.id).n, 1, "a refused save leaves nothing behind");

  await saveRevision(env, { id, base: 1, fields: draft({ slug: "better-name" }), by: ANA });
  await publishPost(env, { id, revision: 2, githubId: 101 });
  assert.equal((await get(env, "/blog/better-name")).status, 200);
  await assert.rejects(saveRevision(env, { id, base: 2, fields: draft({ slug: "third-name" }), by: ANA }), refused("slug_frozen"));
  await unpublishPost(env, { id, githubId: 101 });
  await assert.rejects(saveRevision(env, { id, base: 2, fields: draft({ slug: "third-name" }), by: ANA }), refused("slug_frozen"), "still frozen once unpublished");
});

test("blog: a save or publish from an older revision is refused, and only a person publishes", async () => {
  const env = mkEnv();
  const { id } = await createPost(env, draft(), ANA);
  await saveRevision(env, { id, base: 1, fields: draft({ title: "Second" }), by: ANA });
  await assert.rejects(saveRevision(env, { id, base: 1, fields: draft({ slug: "sneaky", title: "Lost" }), by: ANA }), refused("stale"));
  assert.equal(env.DB.db.prepare("SELECT slug FROM posts").get().slug, "made-up-post", "a stale save moves no address");
  for (const revision of [1, 3, undefined]) await assert.rejects(publishPost(env, { id, revision, githubId: 101 }), refused("stale"));
  for (const githubId of [undefined, 0, "101"]) await assert.rejects(publishPost(env, { id, revision: 2, githubId }), refused("person_required"));
  await assert.rejects(publishPost(env, { id: "nope", revision: 1, githubId: 101 }), refused("not_found"));
  await assert.rejects(unpublishPost(env, { id, githubId: 101 }), refused("not_published"));
  assert.equal((await get(env, "/blog/made-up-post")).status, 404);
});

test("blog: a save is refused when the site couldn't show it", async () => {
  const env = mkEnv();
  for (const [o, code] of [
    [{ title: " " }, "missing"], [{ title: "Two\nlines" }, "bad_text"], [{ description: "Bell \x07" }, "bad_text"], [{ body: "Half \ud83d" }, "bad_text"], [{ body: "x".repeat(100_001) }, "too_long"],
    [{ type: "essay" }, "bad_choice"], [{ format: "x" }, "bad_choice"], [{ category: "Misc" }, "bad_choice"], [{ author_github_id: "101" }, "missing"],
    [{ body: "# Too big" }, "bad_markdown"], [{ body: "{{figure board | Board}}" }, "bad_markdown"], [{ body: "[x](javascript:alert(1))" }, "bad_markdown"],
    [{ image: "https://elsewhere.test/a.webp", image_alt: "x" }, "bad_image"], [{ image: "/no-such.webp", image_alt: "x" }, "bad_image"], [{ image: "/changelog-art/pulling-together.webp" }, "missing"],
  ]) await assert.rejects(createPost(env, draft(o), ANA), refused(code), JSON.stringify(o).slice(0, 80));
  assert.equal(env.DB.db.prepare("SELECT count(*) n FROM posts").get().n, 0);
});

test("blog: with the database down, readers get the deployed list and a 503 for its posts, and the jobs stop", async () => {
  const env = mkEnv();
  const sent = outbox();
  const logged = mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1 is down"); } };
  for (const [path, file] of Object.entries(LISTS)) assert.deepEqual(await page(env, path), { status: 200, text: read(file) }, path);
  assert.equal((await get(env, `/blog/${FILE_POST}`)).status, 200);
  assert.equal((await get(env, "/blog/made-up-post")).status, 503);
  await assert.rejects(publishedPosts(env));
  await assert.rejects(sendNewPosts(env));
  assert.deepEqual(sent, []);
  logged.mock.restore();
});

test("blog Markdown: fenced code is escaped text, kept as written", () => {
  assert.equal(markdown("Run:\n```js\nif (a < b && c) {\n\n  // *not* _em_ [x](y)\n}\n```\nThen."),
    '<p>Run:</p>\n<pre tabindex="0"><code class="language-js">if (a &lt; b &amp;&amp; c) {\n\n  // *not* _em_ [x](y)\n}\n</code></pre>\n<p>Then.</p>');
  assert.equal(markdown("~~~~\n```\n~~~\n~~~~"), '<pre tabindex="0"><code>```\n~~~\n</code></pre>');
  assert.equal(markdown('```"><script>\nx\n```'), '<pre tabindex="0"><code>x\n</code></pre>');
});

test("blog Markdown: quotes, numbered lists, _italics_ and pictures from yoke.is", () => {
  assert.equal(markdown("> One\n> two.\n>\n> 1. A\n> 2. B"), "<blockquote>\n<p>One two.</p>\n<ol>\n  <li>A</li>\n  <li>B</li>\n</ol>\n</blockquote>");
  assert.equal(markdown("3. Three\n4. Four"), '<ol start="3">\n  <li>Three</li>\n  <li>Four</li>\n</ol>');
  assert.equal(markdown("1. One\n\n1. Two\n\n~~~\nx\n~~~\n\n3. Three"), '<ol>\n  <li>One</li>\n  <li>Two</li>\n</ol>\n<pre tabindex="0"><code>x\n</code></pre>\n<ol start="3">\n  <li>Three</li>\n</ol>');
  assert.equal(markdown('An _italic_, "_quoted_", snake_case_name, `_code_` and [_link_](/a_b_c).'),
    '<p>An <em>italic</em>, &quot;<em>quoted</em>&quot;, snake_case_name, <code>_code_</code> and <a href="/a_b_c"><em>link</em></a>.</p>');
  assert.equal(markdown('![A "cart" of *blocks*](/changelog-art/a_b_c.webp)'), '<p><img src="/changelog-art/a_b_c.webp" alt="A &quot;cart&quot; of *blocks*" loading="lazy"></p>');
  for (const [md, why] of [
    ["![x](https://elsewhere.test/a.png)", /path on yoke\.is/], ["![x](//elsewhere.test/a.png)", /path on yoke\.is/], ["![x](/../a.png)", /path on yoke\.is/], ["![x](/api/thing)", /path on yoke\.is/], ["![](/a.png)", /description/],
    ["> a\nb", /every line/], ["> > a", /inside a quote/], ["- a\n  - b", /list item/], ["Intro:\n- a", /list item/], ["* a", /list item/],
  ]) assert.throws(() => markdown(md), why, md);
});
