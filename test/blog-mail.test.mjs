// Run: node --test test/*.test.mjs. Blog email on the changelog's list: real SQLite with the real
// migrations, the deployed /blog/posts.json served by a fake ASSETS, and Resend faked by replacing fetch.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { sendReleases } from "../src/release-mail.js";
import { sendNewPosts } from "../src/blog-mail.js";
import { build } from "../tools/blog.mjs";
import { d1 } from "./d1.mjs";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function resend(status = 200) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(status === 200 ? { id: "re_1", data: [] } : { message: "down" }), { status });
  };
  return calls;
}

const DAY = 24 * 60 * 60 * 1000;
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

// `posts` is what the deployed site lists at /blog/posts.json; tests change it to "deploy".
function mkEnv(o = {}) {
  const env = {
    posts: [],
    assetRequests: [],
    DB: d1(), IP_SALT: "salt", RESEND_API_KEY: "re_test", MAIL_FROM: "Yoke <hello@yoke.is>", BLOG_MAIL_ENABLED: "true", ...o,
  };
  env.ASSETS = {
    fetch: async (req) => {
      const url = new URL(req.url ?? req);
      env.assetRequests.push(url.pathname);
      if (url.pathname === "/blog/posts.json") return new Response(JSON.stringify(env.posts), { headers: { "content-type": "application/json" } });
      return new Response("asset");
    },
  };
  return env;
}
const post = (slug, o = {}) => ({ slug, title: `Title of ${slug}`, description: `About ${slug}.`, date: today(), ...o });

function mkCtx() {
  const pending = [];
  return { waitUntil: (p) => pending.push(p), settle: () => Promise.all(pending) };
}
async function call(env, path, init = {}) {
  const ctx = mkCtx();
  const res = await worker.fetch(new Request(`https://yoke.is${path}`, init), env, ctx);
  await ctx.settle();
  return res;
}
const json = (email) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
const form = (body) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
const subscribeBlog = (env, email = "Reader@Example.com") => call(env, "/api/blog/subscribe", json(email));
const subscribeChangelog = (env, email = "reader@example.com") => call(env, "/api/changelog/subscribe", json(email));
const row = (env, email = "reader@example.com") => env.DB.db.prepare("SELECT * FROM changelog_subscribers WHERE email = ?").get(email);
const confirm = (env, email = "reader@example.com") => call(env, "/changelog/confirm", form({ token: row(env, email).token }));
const cool = (env) => env.DB.db.prepare("UPDATE changelog_subscribers SET confirm_sent_at = '2000-01-01T00:00:00Z'").run();
const blogMails = (calls) => calls.filter((c) => c.url === "https://api.resend.com/emails/batch").flatMap((c) => c.body);

// ---- Subscribe ----------------------------------------------------------------------------------------

test("blog subscribe: a new address asks for blog posts only, and gets a confirm link that says so", async () => {
  const env = mkEnv();
  const calls = resend();
  const res = await subscribeBlog(env);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, message: "Check your inbox for a link to confirm. Nothing else is sent until you do." });
  const r = row(env);
  assert.equal(r.status, "pending");
  assert.equal(r.blog, "asked");
  assert.equal(r.changelog, "none", "asking for the blog never signs anyone up for the changelog");
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.subject, /blog/i);
  assert.match(calls[0].body.text, /new posts on the Yoke blog/);
  assert.match(calls[0].body.text, new RegExp(`https://yoke\\.is/changelog/confirm\\?token=${r.token}`));

  await confirm(env);
  assert.equal(row(env).status, "confirmed");
  assert.equal(row(env).blog, "on");
  assert.equal(row(env).changelog, "none");
});

test("blog subscribe: same limits as the changelog form; a form post gets a page that leads back to the blog", async () => {
  resend();
  const keys = [];
  const limited = await subscribeBlog(mkEnv({ WAITLIST_RL: { limit: async ({ key }) => { keys.push(key); return { success: false }; } } }));
  assert.equal(limited.status, 429);
  assert.match(keys[0], /^changelog:[0-9a-f]{64}$/, "one budget per address for the whole list, not one per topic");
  assert.equal((await call(mkEnv(), "/api/blog/subscribe", { ...json("a@b.co"), headers: { "content-type": "application/json", origin: "https://evil.example" } })).status, 403);
  assert.equal((await subscribeBlog(mkEnv(), "nope")).status, 400);
  assert.equal((await call(mkEnv(), "/api/blog/subscribe")).status, 405);

  const page = await call(mkEnv(), "/api/blog/subscribe", form({ email: "reader@example.com" }));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Check your inbox for a link to confirm/);
  assert.match(html, /<a href="\/blog">Back to the blog<\/a>/);
});

test("blog subscribe: a confirmed changelog subscriber must confirm again before any blog email", async () => {
  const env = mkEnv();
  const calls = resend();
  await subscribeChangelog(env);
  await confirm(env);
  const before = row(env);
  assert.equal(before.changelog, "on");
  cool(env);

  await subscribeBlog(env);
  assert.equal(calls.length, 2, "a confirm link, not silence: the address is confirmed for the changelog only");
  assert.equal(row(env).blog, "asked", "not on until the owner of the address clicks");
  assert.equal(row(env).status, "confirmed", "still gets the changelog meanwhile");

  await confirm(env);
  assert.equal(row(env).blog, "on");
  assert.equal(row(env).changelog, "on");
  assert.equal(row(env).confirmed_at, before.confirmed_at, "the changelog's place is kept");
  assert.equal(row(env).sent_through, before.sent_through);

  cool(env);
  await subscribeBlog(env);
  assert.equal(calls.length, 2, "both topics on: nothing to confirm, nothing sent");
});

test("changelog subscribe: a confirmed blog-only address must confirm the changelog too", async () => {
  const env = mkEnv();
  const calls = resend();
  await subscribeBlog(env);
  await confirm(env);
  cool(env);
  await subscribeChangelog(env);
  assert.equal(calls.length, 2);
  assert.equal(row(env).changelog, "asked");
  await confirm(env);
  assert.equal(row(env).changelog, "on");
});

test("blog-only subscribers get no release email", async () => {
  const env = mkEnv({ RELEASE_MAIL_ENABLED: "true" });
  resend();
  await subscribeBlog(env);
  await confirm(env);
  const published = new Date(Date.now() - 2 * 3600e3).toISOString();
  env.DB.db.prepare("UPDATE changelog_subscribers SET confirmed_at = '2000-01-02T00:00:00.000Z'").run();
  env.DB.db.prepare("INSERT INTO release_mail_activation VALUES (1, '2000-01-01T00:00:00.000Z')").run();
  env.DB.db.prepare("INSERT INTO releases_cache VALUES (1, ?, ?)").run(JSON.stringify([{ tag: "v9.0.0", published }]), published);
  const calls = resend();
  assert.deepEqual(await sendReleases(env), { sent: 0, failed: 0 });
  assert.equal(calls.length, 0);
  env.DB.db.prepare("UPDATE changelog_subscribers SET changelog = 'on'").run();
  assert.deepEqual(await sendReleases(env), { sent: 1, failed: 0 }, "the same subscriber with the changelog on gets it");
});

test("unsubscribe stops every topic; subscribing to the blog again never brings the changelog back", async () => {
  const env = mkEnv();
  resend();
  await subscribeChangelog(env);
  await confirm(env);
  cool(env);
  await subscribeBlog(env);
  await confirm(env);
  const { token } = row(env);
  await call(env, `/changelog/unsubscribe?token=${token}`, form({ "List-Unsubscribe": "One-Click" }));
  assert.equal(row(env).status, "unsubscribed");

  cool(env);
  await subscribeBlog(env);
  await confirm(env);
  assert.equal(row(env).status, "confirmed");
  assert.equal(row(env).blog, "on");
  assert.equal(row(env).changelog, "none", "only what was asked for since the unsubscribe");
});

test("an address unsubscribed before topics existed (changelog still 'on') gets only the blog back", async () => {
  const env = mkEnv();
  resend();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, ip_hash) VALUES ('reader@example.com', ?, 'unsubscribed', '2026-12-01T00:00:00Z', 'h')").run("d".repeat(64));
  assert.equal(row(env).changelog, "on", "the column default, as code from before the migration leaves it");
  await subscribeBlog(env);
  await confirm(env);
  assert.equal(row(env).blog, "on");
  assert.equal(row(env).changelog, "none");
});

test("after an unsubscribe, asking for both topics before confirming turns both on", async () => {
  const env = mkEnv();
  resend();
  await subscribeChangelog(env);
  await confirm(env);
  await call(env, "/changelog/unsubscribe", form({ token: row(env).token }));
  cool(env);
  await subscribeChangelog(env);
  await subscribeBlog(env);
  await confirm(env);
  assert.equal(row(env).changelog, "on");
  assert.equal(row(env).blog, "on");
});

test("the confirm page says exactly what confirming turns on", async () => {
  const env = mkEnv();
  resend();
  await subscribeBlog(env);
  const page = await (await call(env, `/changelog/confirm?token=${row(env).token}`)).text();
  assert.match(page, /Get new posts on the Yoke blog by email\./);
  assert.doesNotMatch(page, /what's new in Yoke|what&#39;s new in Yoke/);
  const done = await (await confirm(env)).text();
  assert.match(done, /You’re subscribed/);

  // Confirmed for the blog, then the changelog asked: only the changelog is named.
  cool(env);
  await subscribeChangelog(env);
  const second = await (await call(env, `/changelog/confirm?token=${row(env).token}`)).text();
  assert.match(second, /Get what&#39;s new in Yoke, when it ships by email\./);
  assert.doesNotMatch(second, /blog by email/);
});

// ---- New posts by email -------------------------------------------------------------------------------

async function confirmedReader(env, email = "reader@example.com") {
  await subscribeBlog(env, email);
  await confirm(env, email);
}

test("blog mail: stays off until BLOG_MAIL_ENABLED is true; nothing is read or recorded", async () => {
  const env = mkEnv({ BLOG_MAIL_ENABLED: "false" });
  env.posts = [post("one")];
  const calls = resend();
  assert.deepEqual(await sendNewPosts(env), { skipped: "blog mail disabled" });
  assert.deepEqual(env.assetRequests, []);
  assert.equal(calls.length, 0);
  assert.equal(env.DB.db.prepare("SELECT count(*) n FROM blog_posts").get().n, 0);
});

test("blog mail: the first enabled run records what's already live without mailing it", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  env.posts = [post("already-live")];
  const calls = resend();
  const r = await sendNewPosts(env);
  assert.equal(r.sent, 0);
  assert.equal(calls.length, 0);
  assert.equal(env.DB.db.prepare("SELECT first_seen_at FROM blog_posts WHERE slug = 'already-live'").get().first_seen_at, "");
});

test("blog mail: a newly published post goes once to each confirmed blog subscriber, as plain text with one-click unsubscribe", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env, "reader@example.com");
  await subscribeBlog(env, "pending@example.com");
  await subscribeChangelog(env, "changelog-only@example.com");
  await confirm(env, "changelog-only@example.com");
  await confirmedReader(env, "gone@example.com");
  await call(env, "/changelog/unsubscribe", form({ token: row(env, "gone@example.com").token }));
  env.posts = [post("old")];
  await sendNewPosts(env);

  env.posts = [post("fresh", { title: "Fresh <thoughts>" }), post("old")];
  const calls = resend();
  const r = await sendNewPosts(env);
  assert.equal(r.sent, 1);
  const mails = blogMails(calls);
  assert.equal(mails.length, 1);
  const [m] = mails;
  const { token } = row(env);
  assert.deepEqual(m.to, ["reader@example.com"]);
  assert.equal(m.subject, "New on the Yoke blog: Fresh <thoughts>");
  assert.equal(m.html, undefined, "plain text: no tracking pixels, no rewritten links");
  assert.match(m.text, /Fresh <thoughts>\n\nAbout fresh\.\n\nhttps:\/\/yoke\.is\/blog\/fresh/);
  assert.doesNotMatch(m.text, /blog\/old/);
  assert.match(m.text, new RegExp(`Unsubscribe: https://yoke\\.is/changelog/unsubscribe\\?token=${token}`));
  assert.deepEqual(m.headers, { "List-Unsubscribe": `<https://yoke.is/changelog/unsubscribe?token=${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });

  const again = resend();
  assert.equal((await sendNewPosts(env)).sent, 0, "the next run sends nothing");
  assert.equal(again.length, 0);
});

test("blog mail: editing a published post (same slug, new title or text) never sends it again", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.posts = [post("fresh")];
  const first = resend();
  await sendNewPosts(env);
  assert.equal(blogMails(first).length, 1);

  env.posts = [post("fresh", { title: "Fresh, edited", description: "Rewritten." })];
  const calls = resend();
  assert.equal((await sendNewPosts(env)).sent, 0);
  assert.equal(calls.length, 0);
});

test("blog mail: a post that was already old when first listed is recorded, never mailed", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.posts = [post("backfilled", { date: daysAgo(30) })];
  const calls = resend();
  assert.equal((await sendNewPosts(env)).sent, 0);
  assert.equal(calls.length, 0);
});

test("blog mail: someone who confirms after a post went out doesn't get it", async () => {
  const env = mkEnv();
  resend();
  await sendNewPosts(env);
  env.posts = [post("fresh")];
  await sendNewPosts(env);
  await confirmedReader(env, "late@example.com");
  const calls = resend();
  assert.equal((await sendNewPosts(env)).sent, 0);
  assert.equal(calls.length, 0);
});

test("blog mail: a failed send is given back and goes out on the next run", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.posts = [post("fresh")];
  resend(500);
  const r = await sendNewPosts(env);
  assert.equal(r.sent, 0);
  assert.equal(r.failed, 1);
  const calls = resend();
  assert.equal((await sendNewPosts(env)).sent, 1);
  assert.equal(blogMails(calls).length, 1);
});

test("blog mail: a first run where every listed post is unreadable activates nothing", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  env.posts = [{ slug: 7, title: "No slug", description: "x", date: today() }];
  await assert.rejects(sendNewPosts(env), /no readable posts/);
  assert.equal(env.DB.db.prepare("SELECT count(*) n FROM blog_mail_activation").get().n, 0);
  assert.equal(env.DB.db.prepare("SELECT count(*) n FROM blog_posts").get().n, 0);
  env.posts = [post("live")];
  const calls = resend();
  assert.equal((await sendNewPosts(env)).sent, 0, "still the first run: live posts are history");
  assert.equal(calls.length, 0);
});

test("blog mail: a first run records unreadable entries as history too, so fixing one later never mails it", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  env.posts = [post("good"), post("typo", { date: "2026-02-30", title: { not: "a string" } })];
  await sendNewPosts(env);
  assert.deepEqual(env.DB.db.prepare("SELECT slug, title, first_seen_at FROM blog_posts ORDER BY slug").all().map((r) => ({ ...r })),
    [{ slug: "good", title: "Title of good", first_seen_at: "" }, { slug: "typo", title: "", first_seen_at: "" }]);
  env.posts = [post("good"), post("typo")];
  const calls = resend();
  await sendNewPosts(env);
  assert.equal(calls.length, 0);
});

test("blog mail: an unreadable posts.json sends nothing and records nothing", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.ASSETS = { fetch: async () => new Response("<html>not found</html>", { status: 404 }) };
  const calls = resend();
  await assert.rejects(sendNewPosts(env), /posts\.json/);
  assert.equal(calls.length, 0);
});

test("cron: the 15-minute run sends new blog posts", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.posts = [post("fresh")];
  const calls = resend();
  const ctx = mkCtx();
  await worker.scheduled({ cron: "*/15 * * * *" }, env, ctx);
  await ctx.settle();
  assert.equal(blogMails(calls).length, 1);
});

// ---- The box on the blog ------------------------------------------------------------------------------

test("blog pages: a compact subscribe box at the top of /blog and of every post, with no privacy line under it", () => {
  const built = build();
  const pages = Object.entries(built).filter(([p]) => p.endsWith(".html"));
  assert.ok(pages.length >= 2);
  for (const [path, html] of pages) {
    const box = html.match(/<form class="blog-subscribe" method="post" action="\/api\/blog\/subscribe">[\s\S]*?<\/form>/);
    assert.ok(box, `${path}: has the box`);
    assert.match(box[0], /Subscribe to get updates/);
    assert.match(box[0], /<input id="blog-email" name="email" type="email" autocomplete="email" required/);
    assert.match(box[0], /role="status"/);
    assert.doesNotMatch(box[0], /blog-privacy|only to email you/);
    assert.ok(html.indexOf("blog-subscribe") < html.indexOf("<h1"), `${path}: the box comes before the title`);
    assert.match(html, /<script src="\/blog-subscribe\.js" defer><\/script>/);
  }
});

test("blog build: /blog/posts.json lists each post's slug, title, description and date for the mail cron", () => {
  const list = JSON.parse(build()["blog/posts.json"]);
  assert.ok(list.length >= 1);
  for (const p of list) assert.deepEqual(Object.keys(p), ["slug", "title", "description", "date"]);
  assert.ok(list.some((p) => p.slug === "why-im-building-yoke"));
});

// ---- Review follow-ups --------------------------------------------------------------------------------

test("blog mail: a first run that fails midway leaves no activation behind, so live posts are never mailed", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  env.posts = [post("already-live")];
  const batch = env.DB.batch;
  env.DB.batch = async () => { throw new Error("D1 went away"); };
  await assert.rejects(sendNewPosts(env), /D1 went away/);
  env.DB.batch = batch;
  const calls = resend();
  assert.equal((await sendNewPosts(env)).sent, 0);
  assert.equal(calls.length, 0);
});

test("an old confirm link used after unsubscribing confirms nothing", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await call(env, "/changelog/unsubscribe", form({ token: row(env).token }));
  const res = await confirm(env);
  assert.doesNotMatch(await res.text(), /You’re subscribed/);
  assert.equal(row(env).status, "unsubscribed");
});

test("an unsubscribe landing between the confirm check and its write never shows 'You’re subscribed'", async () => {
  const env = mkEnv();
  resend();
  await subscribeBlog(env);
  const { token } = row(env);
  const prepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    if (/^UPDATE changelog_subscribers SET status = 'confirmed'/.test(sql)) {
      env.DB.db.prepare("UPDATE changelog_subscribers SET status = 'unsubscribed', changelog = 'none', blog = 'none' WHERE token = ?").run(token);
    }
    return prepare(sql);
  };
  const res = await call(env, "/changelog/confirm", form({ token }));
  env.DB.prepare = prepare;
  assert.equal(res.status, 410);
  assert.doesNotMatch(await res.text(), /You’re subscribed/);
  assert.equal(row(env).status, "unsubscribed");
});

test("confirming again from an address that is already subscribed still says so", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  const before = row(env);
  const res = await confirm(env);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /You’re subscribed/);
  assert.deepEqual(row(env), before, "a repeat click changes nothing");
});

test("asking for a second topic inside the cooldown still sends a link, naming both topics", async () => {
  const env = mkEnv();
  const calls = resend();
  await subscribeChangelog(env);
  await subscribeBlog(env);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.text, /new posts on the Yoke blog/);
  assert.match(calls[1].body.text, /what's new in Yoke/);
  assert.equal(calls[1].body.subject, "Confirm Yoke emails", "the subject doesn't name just one of two topics");
  await subscribeBlog(env);
  assert.equal(calls.length, 2, "asking again for the same topic waits out the cooldown");
});

test("two requests at once for a newly asked topic send one link", async () => {
  const env = mkEnv();
  const calls = resend();
  await subscribeChangelog(env);
  await Promise.all([subscribeBlog(env), subscribeBlog(env)]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.subject, "Confirm Yoke emails", "changelog still pending too, so both are named");
  assert.deepEqual(calls[1].body.to, ["reader@example.com"]);
  assert.match(calls[1].body.text, new RegExp(`confirm\\?token=${row(env).token}`));
});

test("a stale confirm link opened after an unsubscribe says so, with no button", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  const { token } = row(env);
  await call(env, "/changelog/unsubscribe", form({ token }));
  const res = await call(env, `/changelog/confirm?token=${token}`);
  assert.equal(res.status, 410);
  const html = await res.text();
  assert.match(html, /nothing left to confirm/);
  assert.doesNotMatch(html, /<button/);
});

test("error pages from a confirm or unsubscribe link lead to the home page, not the changelog", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  const { token } = row(env);
  await call(env, "/changelog/unsubscribe", form({ token }));
  const pages = [
    await call(env, "/changelog/confirm?token=abc"),
    await call(env, "/changelog/unsubscribe", form({ token: "<x>" })),
    await call(env, "/changelog/confirm", form({ token: "f".repeat(64) })),
    await call(env, `/changelog/confirm?token=${token}`),
    await call(env, "/changelog/confirm", form({ token })),
  ];
  assert.deepEqual(pages.map((r) => r.status), [400, 400, 404, 410, 410]);
  for (const r of pages) assert.match(await r.text(), /<a href="\/">Back to yoke\.is<\/a>/);
});

test("blog mail: a listed post with a malformed date is skipped", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.posts = [post("odd", { date: "Dec 15" }), post("impossible", { date: "2026-13-45" }), post("rollover", { date: "2026-02-30" }), post("listed")];
  const calls = resend();
  await sendNewPosts(env);
  const first = blogMails(calls);
  assert.equal(first.length, 1);
  assert.match(first[0].text, /blog\/listed/);
  assert.doesNotMatch(first[0].text, /blog\/(odd|impossible|rollover)/);
  assert.equal(env.DB.db.prepare("SELECT count(*) n FROM blog_posts WHERE slug IN ('odd', 'impossible', 'rollover')").get().n, 0, "not recorded either, so a fixed date still gets mailed");
  // Cron runs are 15 minutes apart; make the earlier one earlier rather than racing the clock.
  env.DB.db.prepare("UPDATE blog_posts SET first_seen_at = '2000-01-01T00:00:00.000Z' WHERE first_seen_at != ''").run();
  env.DB.db.prepare("UPDATE changelog_subscribers SET blog_sent_through = '2000-01-01T00:00:00.000Z'").run();
  env.posts = [post("rollover"), post("listed")];
  const fixed = resend();
  await sendNewPosts(env);
  assert.match(blogMails(fixed)[0]?.text ?? "", /blog\/rollover/, "once its date is fixed, it goes out");
});

test("confirm and unsubscribe pages lead back to the right place", async () => {
  const env = mkEnv();
  resend();
  await subscribeBlog(env);
  const { token } = row(env);
  assert.match(await (await call(env, `/changelog/confirm?token=${token}`)).text(), /<a href="\/blog">Back to the blog<\/a>/);
  assert.match(await (await confirm(env)).text(), /<a href="\/blog">Back to the blog<\/a>/);
  const unsub = await (await call(env, "/changelog/unsubscribe", form({ token }))).text();
  assert.match(unsub, /<a href="\/">Back to yoke\.is<\/a>/);
});

test("blog mail: subscribers at different places in one run past a batch of 99, and a post since taken down", async () => {
  const env = mkEnv();
  resend();
  await sendNewPosts(env);
  env.posts = [post("first")];
  await sendNewPosts(env);
  env.DB.db.prepare("UPDATE blog_posts SET first_seen_at = '2000-01-01T00:00:00.000Z' WHERE slug = 'first'").run();
  const add = env.DB.db.prepare("INSERT INTO changelog_subscribers (email, token, status, created_at, ip_hash, changelog, blog, blog_sent_through) VALUES (?, ?, 'confirmed', 'x', 'h', 'none', 'on', ?)");
  const firstAt = env.DB.db.prepare("SELECT first_seen_at FROM blog_posts WHERE slug = 'first'").get().first_seen_at;
  for (let i = 0; i < 120; i++) add.run(`r${i}@example.com`, i.toString(16).padStart(64, "0"), i % 2 ? firstAt : "");
  env.posts = [post("second"), post("first")];
  const calls = resend();
  const r = await sendNewPosts(env);
  assert.equal(r.sent, 120);
  const mails = blogMails(calls);
  assert.equal(mails.length, 120);
  assert.ok(calls.every((c) => c.body.length <= 99));
  const odd = mails.find((m) => m.to[0] === "r1@example.com");
  const even = mails.find((m) => m.to[0] === "r0@example.com");
  assert.equal(odd.subject, "New on the Yoke blog: Title of second");
  assert.equal(even.subject, "2 new posts on the Yoke blog");

  // A recorded post that's no longer listed isn't mailed (there's nothing to link to).
  env.posts = [post("third"), post("second"), post("first")];
  await sendNewPosts(env);
  env.DB.db.prepare("UPDATE changelog_subscribers SET blog_sent_through = ?").run(firstAt);
  env.posts = [post("second"), post("first")];
  const later = resend();
  await sendNewPosts(env);
  const again = blogMails(later);
  assert.equal(again.length, 120);
  assert.ok(again.every((m) => m.subject === "New on the Yoke blog: Title of second" && !/third/.test(m.text)));
});

test("blog mail: a listed post without a string description is skipped, never mailed as 'undefined'", async () => {
  const env = mkEnv();
  resend();
  await confirmedReader(env);
  await sendNewPosts(env);
  env.posts = [post("broken", { description: undefined }), post("fine")];
  const calls = resend();
  await sendNewPosts(env);
  const mails = blogMails(calls);
  assert.equal(mails.length, 1);
  assert.doesNotMatch(mails[0].text, /undefined|blog\/broken/);
});
