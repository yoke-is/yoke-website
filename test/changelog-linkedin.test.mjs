// Run: node --test test/*.test.mjs. Posting the same updates to Yoke's LinkedIn page, against real
// SQLite with the real migrations. LinkedIn is a fake fetch: no test reaches the real LinkedIn API.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { d1 } from "./d1.mjs";
import { postNewToLinkedIn, littleText, POSTS_URL, TOKEN_URL } from "../src/changelog-linkedin.js";
import { postNewToX } from "../src/changelog-x.js";
import { run as authorize } from "../tools/linkedin-authorize.mjs";

const MIGRATIONS = ["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql", "0009_signup_release_mail.sql", "0010_x_posts.sql", "0011_x_oauth.sql", "0012_linkedin.sql"];
const SECRETS = { LINKEDIN_CLIENT_ID: "li-client", LINKEDIN_CLIENT_SECRET: "li-secret", LINKEDIN_REFRESH_TOKEN: "li-refresh", LINKEDIN_ORG_ID: "4242" };

const rss = (posts) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Yoke blog</title>${posts.map((p) => `
    <item><title>${p.title}</title><link>https://yoke.is/blog/${p.slug}</link><pubDate>${p.date ?? "Mon, 14 Dec 2026 00:00:00 GMT"}</pubDate>
      <description>&lt;p&gt;${p.lead}&lt;/p&gt;</description></item>`).join("")}</channel></rss>`;

function setup({ blog = [], mode = "true", secrets = SECRETS } = {}) {
  const state = { blog };
  const env = {
    DB: d1(MIGRATIONS),
    ...secrets,
    ...(mode ? { LINKEDIN_POST_ENABLED: mode } : {}),
    ASSETS: { fetch: async () => new Response(rss(state.blog)) },
  };
  return { env, state };
}

let n = 0;
function addEntry(env, title = `Entry ${++n}`) {
  const sha = String(++n).padStart(7, "0").padEnd(40, "b");
  const now = new Date(Date.now() + n).toISOString();
  env.DB.db.prepare("INSERT INTO changelog_entries (sha, slug, pr, shipped_at, title, summary, bullets, change_type, categories, created_at, notified_at) VALUES (?, ?, 1, ?, ?, 's', '[]', 'feature', '[]', ?, NULL)")
    .run(sha, `${sha.slice(0, 7)}-entry`, now, title, now);
  return { sha, slug: `${sha.slice(0, 7)}-entry` };
}

// The fake LinkedIn API: its token endpoint gives access-N for the valid refresh token (which it
// returns unchanged, as LinkedIn does), and `reply` answers each post. Every call is recorded.
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function fakeLinkedIn(reply = () => new Response(null, { status: 201, headers: { "x-restli-id": `urn:li:share:${Date.now()}` } }), auth = { valid: "li-refresh" }) {
  const calls = [];
  calls.tokens = [];
  let t = 0;
  globalThis.fetch = async (url, init) => {
    if (url === TOKEN_URL) {
      const form = Object.fromEntries(new URLSearchParams(init.body));
      calls.tokens.push(form);
      if (form.grant_type !== "refresh_token" || form.refresh_token !== auth.valid) return Response.json({ error: "invalid_request" }, { status: 400 });
      t++;
      return Response.json({ access_token: `li-access-${t}`, expires_in: 5184000, refresh_token: auth.valid, refresh_token_expires_in: 31536000 });
    }
    assert.equal(url, POSTS_URL, "only LinkedIn's Posts API is called");
    const call = { headers: init.headers, body: JSON.parse(init.body) };
    calls.push(call);
    return reply(call, calls.length);
  };
  return calls;
}
const rows = (env) => env.DB.db.prepare("SELECT kind, key, history, posted_at, post_id, attempts FROM linkedin_posts ORDER BY kind, key").all();
function captureLog() {
  const lines = [], real = { log: console.log, error: console.error };
  console.log = (...a) => lines.push(a.join(" "));
  console.error = (...a) => lines.push(a.join(" "));
  return { lines, restore: () => { console.log = real.log; console.error = real.error; } };
}

test("LinkedIn: wrangler.toml ships it off, and off reads and calls nothing", async () => {
  const toml = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^LINKEDIN_POST_ENABLED = "false"/m);
  const calls = fakeLinkedIn();
  const noDb = { prepare() { throw new Error("no database work when off"); } };
  assert.deepEqual(await postNewToLinkedIn({ DB: noDb, ...SECRETS, LINKEDIN_POST_ENABLED: "false" }), { skipped: "LinkedIn posting disabled" });
  assert.deepEqual(await postNewToLinkedIn({ DB: noDb, ...SECRETS }), { skipped: "LinkedIn posting disabled" });
  assert.equal(calls.length + calls.tokens.length, 0);
});

test("LinkedIn: dry-run, and live without the page id, show the post with its card and write nothing", async () => {
  for (const s of [{ mode: "dry-run" }, { mode: "true", secrets: { ...SECRETS, LINKEDIN_ORG_ID: "" } }]) {
    const { env } = setup({ ...s, blog: [{ slug: "hello", title: "Hello", lead: "Why we built it." }] });
    addEntry(env, "Reply to any message");
    const calls = fakeLinkedIn();
    const log = captureLog();
    let out;
    try { out = await postNewToLinkedIn(env); } finally { log.restore(); }
    assert.equal(out.dryRun, true);
    assert.equal(calls.length + calls.tokens.length, 0);
    assert.deepEqual(rows(env), []);
    assert.match(log.lines.join("\n"), /LinkedIn dry run \(sample[^\n]*\nWhy we built it\.\n\n\[card\] Hello: The Yoke blog \(https:\/\/yoke\.is\/blog\/hello\)/);
  }
});

test("LinkedIn: the first live run marks history only in its own table; X's stays untouched", async () => {
  const { env } = setup({ blog: [{ slug: "old", title: "Old", lead: "Old post." }] });
  env.X_POST_ENABLED = "true";
  addEntry(env);
  const calls = fakeLinkedIn();
  assert.deepEqual(await postNewToLinkedIn(env), { posted: 0, failed: 0 });
  assert.equal(calls.length + calls.tokens.length, 0);
  assert.deepEqual(rows(env).map((r) => [r.kind, r.history]), [["blog", 1], ["changelog", 1]]);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS c FROM x_posts").get().c, 0);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS c FROM x_post_activation").get().c, 0);
});

test("LinkedIn: a new blog post goes out once, as the page, with its card and escaped text", async () => {
  const { env, state } = setup();
  const calls = fakeLinkedIn(() => new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:77" } }));
  await postNewToLinkedIn(env);
  state.blog = [{ slug: "agents", title: "Agents (and people)", lead: "Why #agents need a *human* @ the wheel." }];
  assert.deepEqual(await postNewToLinkedIn(env), { posted: 1, failed: 0 });
  assert.equal(calls.length, 1);
  const { headers, body } = calls[0];
  assert.equal(headers.authorization, "Bearer li-access-1");
  assert.equal(headers["linkedin-version"], "202611");
  assert.equal(headers["x-restli-protocol-version"], "2.0.0");
  assert.deepEqual(body, {
    author: "urn:li:organization:4242",
    commentary: "Why \\#agents need a \\*human\\* \\@ the wheel.",
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    content: { article: { source: "https://yoke.is/blog/agents", title: "Agents (and people)", description: "The Yoke blog" } },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  });
  assert.equal(rows(env).find((r) => r.kind === "blog").post_id, "urn:li:share:77");
  assert.deepEqual(await postNewToLinkedIn(env), { posted: 0, failed: 0 });
  assert.equal(calls.length, 1);
});

test("LinkedIn: changelog entries go out together, the line without the link, the card on the changelog", async () => {
  const { env } = setup();
  const calls = fakeLinkedIn();
  await postNewToLinkedIn(env);
  addEntry(env, "Reply to any message");
  addEntry(env, "Faster board");
  assert.deepEqual(await postNewToLinkedIn(env), { posted: 1, failed: 0 });
  assert.equal(calls[0].body.commentary, "Just shipped: Reply to any message and Faster board");
  assert.deepEqual(calls[0].body.content.article, { source: "https://yoke.is/changelog", title: "What's new in Yoke", description: "2 changes to Yoke" });
  // One entry: its own link and title.
  const { env: one } = setup();
  const calls2 = fakeLinkedIn();
  await postNewToLinkedIn(one);
  const e = addEntry(one, "Share from a canvas");
  await postNewToLinkedIn(one);
  assert.deepEqual(calls2[0].body.content.article, { source: `https://yoke.is/changelog?item=${e.slug}`, title: "Share from a canvas", description: "The Yoke changelog" });
});

test("LinkedIn: little text escapes every reserved character", () => {
  assert.equal(littleText("a|b{c}d@e[f]g(h)i<j>k#l\\m*n_o~p plain."), "a\\|b\\{c\\}d\\@e\\[f\\]g\\(h\\)i\\<j\\>k\\#l\\\\m\\*n\\_o\\~p plain.");
});

test("LinkedIn: signs in with the secret's token (client id and secret in the form), reuses the access token, and a new secret starts over", async () => {
  const { env } = setup();
  const auth = { valid: "li-refresh" };
  const calls = fakeLinkedIn(undefined, auth);
  await postNewToLinkedIn(env);
  addEntry(env);
  await postNewToLinkedIn(env);
  assert.deepEqual(calls.tokens, [{ grant_type: "refresh_token", refresh_token: "li-refresh", client_id: "li-client", client_secret: "li-secret" }]);
  env.DB.db.prepare("UPDATE linkedin_posts SET posted_at = '2000-01-01T00:00:00Z' WHERE kind = 'changelog'").run();
  addEntry(env);
  await postNewToLinkedIn(env);
  assert.equal(calls.tokens.length, 1, "the cached access token is reused");
  assert.equal(calls.at(-1).headers.authorization, "Bearer li-access-1");
  env.LINKEDIN_REFRESH_TOKEN = auth.valid = "li-refresh-2";
  env.DB.db.prepare("UPDATE linkedin_posts SET posted_at = '2000-01-01T00:00:00Z' WHERE kind = 'changelog'").run();
  addEntry(env);
  await postNewToLinkedIn(env);
  assert.equal(calls.tokens.at(-1).refresh_token, "li-refresh-2");
});

test("LinkedIn: a refused sign-in posts nothing and logs no token", async () => {
  const { env } = setup();
  const calls = fakeLinkedIn(undefined, { valid: "something-else" });
  await postNewToLinkedIn(env);
  addEntry(env);
  const log = captureLog();
  let out;
  try { out = await postNewToLinkedIn(env); } finally { log.restore(); }
  assert.deepEqual(out, { posted: 0, failed: 0, signIn: "failed" });
  assert.equal(calls.length, 0);
  assert.match(log.lines.join("\n"), /LinkedIn sign-in failed; nothing posted this run: LinkedIn token request failed: 400 invalid_request/);
  assert.doesNotMatch(log.lines.join("\n"), /li-refresh|li-secret/);
});

test("LinkedIn: 401 drops the access token and waits without using an attempt; 403 and 429 wait; a duplicate counts as posted; a 422 counts", async () => {
  const answers = [];
  const { env } = setup();
  const calls = fakeLinkedIn(() => answers.shift());
  await postNewToLinkedIn(env);
  addEntry(env);
  const step = async (res) => {
    answers.push(res);
    env.DB.db.prepare("UPDATE linkedin_posts SET retry_at = NULL").run();
    const log = captureLog();
    try { return await postNewToLinkedIn(env); } finally { log.restore(); }
  };
  const attempts = () => env.DB.db.prepare("SELECT max(attempts) AS a FROM linkedin_posts WHERE history = 0").get().a;
  await step(new Response("expired", { status: 401 }));
  assert.equal(attempts(), 0);
  assert.equal(env.DB.db.prepare("SELECT access_token FROM linkedin_oauth").get().access_token, null);
  await step(new Response("ACCESS_DENIED", { status: 403 }));
  await step(new Response("TOO_MANY_REQUESTS", { status: 429 }));
  await step(new Response("busy", { status: 503 }));
  await step(new Response("CONFLICT", { status: 409 }));
  assert.equal(attempts(), 0);
  answers.push(new Response("UPGRADE_REQUIRED", { status: 426 }));
  env.DB.db.prepare("UPDATE linkedin_posts SET retry_at = NULL").run();
  const log = captureLog();
  try { await postNewToLinkedIn(env); } finally { log.restore(); }
  assert.match(log.lines.join("\n"), /426 .*LINKEDIN_VERSION 202611/);
  assert.equal(attempts(), 0);
  assert.notEqual(env.DB.db.prepare("SELECT max(retry_at) AS r FROM linkedin_posts WHERE history = 0").get().r, null);
  await step(new Response("UNPROCESSABLE_ENTITY", { status: 422 }));
  assert.equal(attempts(), 1);
  assert.deepEqual(await step(new Response("Content is a duplicate of urn:li:share:9", { status: 422 })), { posted: 1, failed: 0 });
  assert.equal(calls.length, 8);
});

test("LinkedIn and X post independently from one cron run's data", async () => {
  const { env } = setup();
  Object.assign(env, { X_POST_ENABLED: "true", X_CLIENT_ID: "x", X_CLIENT_SECRET: "x", X_REFRESH_TOKEN: "x" });
  fakeLinkedIn();
  await postNewToLinkedIn(env);
  addEntry(env);
  // X has never run: its first run marks this entry as history; LinkedIn posts it.
  globalThis.fetch = async () => { throw new Error("X is never called on its first run"); };
  assert.deepEqual(await postNewToX(env), { posted: 0, failed: 0 });
  const calls = fakeLinkedIn();
  assert.deepEqual(await postNewToLinkedIn(env), { posted: 1, failed: 0 });
  assert.equal(calls.length, 1);
});

test("LinkedIn: the 15-minute changelog cron calls the hook", async () => {
  const src = await readFile(new URL("../src/worker.js", import.meta.url), "utf8");
  assert.match(src.slice(src.indexOf("async scheduled(")), /postNewToX\(env\)[\s\S]*postNewToLinkedIn\(env\)/);
});

test("linkedin-authorize: trades the code, writes the refresh token mode 600, prints no token; no refresh token saves nothing", async () => {
  for (const refresh of ["li-new-refresh", null]) {
    const out = join(tmpdir(), `li-auth-${process.pid}-${refresh ? 1 : 0}`);
    await rm(out, { force: true });
    const lines = [];
    let authUrl;
    const forms = [];
    globalThis.fetch = async (url, init) => {
      if (url === TOKEN_URL) {
        forms.push(Object.fromEntries(new URLSearchParams(init.body)));
        return Response.json({ access_token: "li-access", expires_in: 5184000, ...(refresh ? { refresh_token: refresh } : {}) });
      }
      return realFetch(url, init);
    };
    const done = authorize({ env: { LINKEDIN_CLIENT_ID: "cid", LINKEDIN_CLIENT_SECRET: "csecret" }, argv: ["--port", "0", "--out", out], log: (l) => {
      lines.push(l);
      const m = l.match(/https:\/\/www\.linkedin\.com\/oauth\/v2\/authorization\?\S+/);
      if (m) authUrl = new URL(m[0]);
    } });
    done.catch(() => {});   // asserted below; settles while the callback is still being fetched
    while (!lines.some((l) => l.startsWith("Waiting"))) await new Promise((r) => setTimeout(r, 5));
    assert.equal(authUrl.searchParams.get("scope"), "w_organization_social");
    const redirect = authUrl.searchParams.get("redirect_uri");
    await realFetch(`${redirect}?state=${authUrl.searchParams.get("state")}&code=the-code`);
    if (refresh) {
      await done;
      assert.equal(await readFile(out, "utf8"), "li-new-refresh");
      assert.equal((await stat(out)).mode & 0o777, 0o600);
      assert.deepEqual(forms[0], { grant_type: "authorization_code", code: "the-code", redirect_uri: redirect, client_id: "cid", client_secret: "csecret" });
      await rm(out);
    } else {
      await assert.rejects(done, /no refresh token/);
      await assert.rejects(stat(out));
    }
    assert.doesNotMatch(lines.join("\n"), /li-new-refresh|li-access|csecret/);
  }
});
