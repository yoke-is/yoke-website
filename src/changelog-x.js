// Posts new changelog entries and new blog posts to X (@yoke_software), once each. The 15-minute
// changelog cron (src/worker.js) calls postNewToX next to the release email.
//
// X_POST_ENABLED picks the mode: "true" posts, "dry-run" only logs what it would post, anything
// else is off (reads and writes nothing). Posting uses OAuth 2.0 user context (src/x-oauth.js):
// "true" without all three secrets (X_CLIENT_ID, X_CLIENT_SECRET, and X_REFRESH_TOKEN from
// tools/x-authorize.mjs) is a dry run. The rotated refresh token and the access token live in
// x_oauth (migration 0011), never in logs.
// What happens when (history on the first live run, claims, batching, retries) is the shared engine,
// src/social-post.js; this file is what is X's own: the text, the sign-in and X's answers.

import { sha256Hex, tokenRequest } from "./x-oauth.js";
import { makePoster } from "./social-post.js";

const SITE = "https://yoke.is";
export const X_ENDPOINT = "https://api.x.com/2/tweets";
// X API v2 problem types (https://api.x.com/2/problems/<type>) that concern the app or account.
const ACCOUNT_PROBLEMS = /\/(client-forbidden|unsupported-authentication|oauth1-permissions|usage-capped)\/?$/;
const problemType = (body) => { try { return String(JSON.parse(body)?.type ?? ""); } catch { return ""; } };
const HIGHLIGHTS = 3;                 // titles named in a changelog post; the rest are "and N more"
const X_LIMIT = 280;
const URL_LENGTH = 23;                // X counts every link as 23 characters (t.co)

// X's weighted length: most Latin, punctuation and symbols count 1, other characters (CJK, emoji) 2.
export function xLength(s) {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return n;
}

function fit(s, budget) {
  s = s.trim();
  if (xLength(s) <= budget) return s;
  const chars = [...s];
  while (chars.length && xLength(chars.join("") + "…") > budget) chars.pop();
  let cut = chars.join("");
  const space = cut.lastIndexOf(" ");
  if (space > cut.length * 0.6) cut = cut.slice(0, space);
  return cut.replace(/[\s,.;:–—-]+$/, "") + "…";
}

// A headline, an optional body and the link, within X's 280. The headline gives way only if it
// alone can't fit; the body is trimmed or dropped first.
export function composePost(headline, body, url) {
  const room = X_LIMIT - URL_LENGTH - 2;   // the link and the blank line before it
  const head = fit(headline, room);
  const left = room - xLength(head) - 2;
  const text = body && left >= 40 ? `${head}\n\n${fit(body, left)}` : head;
  return `${text}\n\n${url}`;
}

export const changelogUrl = (slug) => `${SITE}/changelog?item=${encodeURIComponent(slug)}`;
export const CHANGELOG_URL = `${SITE}/changelog`;

// "Just shipped: A, B and C" for entries oldest first, linking to the one entry or to the changelog.
// Titles are named while they fit; the rest are counted.
export function changelogPost(entries) {
  if (!entries.length) throw new Error("changelogPost: no entries");
  if (entries.length === 1) return composePost(`Just shipped: ${entries[0].title}`, null, changelogUrl(entries[0].slug));
  const titles = entries.map((e) => e.title.trim().replace(/[.!]+$/, ""));
  const sep = titles.some((t) => t.includes(",")) ? "; " : ", ";
  const room = X_LIMIT - URL_LENGTH - 2;
  for (let named = Math.min(HIGHLIGHTS, titles.length); named >= 1; named--) {
    const more = titles.length - named;
    const list = more
      ? `${titles.slice(0, named).join(sep)} and ${more} more`
      : `${titles.slice(0, -1).join(sep)} and ${titles.at(-1)}`;
    const head = `Just shipped: ${list}`;
    if (named === 1 || xLength(head) <= room) return composePost(head, null, CHANGELOG_URL);
  }
}

// The post's hook (its description, the feed's lead paragraph), or its title if it has none.
export const blogPost = (p) => composePost(p.summary || p.title, null, p.url);

const unescapeXml = (s) => s.replace(/&(lt|gt|quot|apos|#39|amp);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", amp: "&" })[e]);
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? unescapeXml(m[1]).trim() : "";
};

// The blog's own feed (built by tools/blog.mjs) lists every post: URL, title and lead paragraph.
export function blogPostsFromRss(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const description = tag(item, "description");
    const para = description.match(/<p>([\s\S]*?)<\/p>/);
    // The description is HTML inside XML: tags stripped, then its own entities decoded.
    const summary = unescapeXml((para ? para[1] : description).replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
    return { url: tag(item, "link"), title: tag(item, "title"), summary, published: Date.parse(tag(item, "pubDate")) || 0 };
  }).filter((p) => p.url.startsWith(`${SITE}/`) && p.title);
}

export async function loadBlogPosts(env) {
  const res = await env.ASSETS.fetch(new Request(`${SITE}/blog/rss.xml`));
  if (!res.ok) throw new Error(`blog feed returned ${res.status}`);
  return blogPostsFromRss(await res.text());
}

const hasCredentials = (env) => Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET && env.X_REFRESH_TOKEN);
const EARLY = 5 * 60 * 1000;          // refresh an access token this long before X says it expires

const readTokens = (env) => env.DB.prepare("SELECT seed, refresh_token, access_token, access_expires_at FROM x_oauth WHERE id = 1").first();
const fresh = (row, now) => Boolean(row?.access_token) && Date.parse(row.access_expires_at) - EARLY > now;

// An access token for posting: the cached one while it lasts, else a refresh. The refresh uses the
// rotated token saved in x_oauth, or the X_REFRESH_TOKEN secret when x_oauth descends from another
// secret (or none), and saves the new refresh token X returns. Two runs refreshing at once: each save
// is conditional on the row it read, and a run whose save or refresh loses takes the winner's saved
// access token. A loser that reads before the winner has saved sits that run out; the next run uses
// the saved tokens. (Overlapping runs need a cron run to outlast 15 minutes.)
export async function accessToken(env, now = Date.now()) {
  const seed = await sha256Hex(env.X_REFRESH_TOKEN);
  const stored = await readTokens(env);
  const row = stored?.seed === seed ? stored : null;
  if (fresh(row, now)) return row.access_token;
  const used = row ? row.refresh_token : env.X_REFRESH_TOKEN;
  let t;
  try {
    t = await tokenRequest({ grant_type: "refresh_token", refresh_token: used }, { clientId: env.X_CLIENT_ID, clientSecret: env.X_CLIENT_SECRET });
  } catch (err) {
    const again = await readTokens(env);
    if (again?.seed === seed && again.refresh_token !== used && fresh(again, now)) return again.access_token;
    throw err;
  }
  const at = new Date(now).toISOString(), expires = new Date(now + t.expiresIn * 1000).toISOString();
  const refresh = t.refreshToken ?? used;
  // X has already retired `used`: if this save is lost and no other run saved a newer token, posting
  // needs a new authorization.
  const lost = "X sign-in: couldn't save the rotated refresh token; if posting stops, run tools/x-authorize.mjs again";
  let saved;
  try {
    const res = row
      ? await env.DB.prepare("UPDATE x_oauth SET refresh_token = ?1, access_token = ?2, access_expires_at = ?3, updated_at = ?4 WHERE id = 1 AND seed = ?5 AND refresh_token = ?6")
        .bind(refresh, t.accessToken, expires, at, seed, used).run()
      : await env.DB.prepare("INSERT INTO x_oauth (id, seed, refresh_token, access_token, access_expires_at, updated_at) VALUES (1, ?1, ?2, ?3, ?4, ?5) " +
        "ON CONFLICT (id) DO UPDATE SET seed = excluded.seed, refresh_token = excluded.refresh_token, access_token = excluded.access_token, " +
        "access_expires_at = excluded.access_expires_at, updated_at = excluded.updated_at WHERE x_oauth.seed <> excluded.seed").bind(seed, refresh, t.accessToken, expires, at).run();
    saved = res.meta.changes > 0;
  } catch (err) {
    console.error(`${lost}:`, err?.message ?? err);
    return t.accessToken;
  }
  if (!saved) {
    // Another run saved first: its chain is the one kept, and its access token is used if fresh.
    // Only a row from another authorization (or none) means this rotation is lost for good.
    const winner = await readTokens(env).catch((err) => { console.error(`${lost}:`, err?.message ?? err); return undefined; });
    if (winner?.seed === seed) return fresh(winner, now) ? winner.access_token : t.accessToken;
    if (winner !== undefined) console.error(lost);
  }
  return t.accessToken;
}

// After X refuses the access token (401), the next run refreshes instead of reusing it; a token
// another run has refreshed since is left alone.
const dropAccessToken = (env, token) => env.DB.prepare("UPDATE x_oauth SET access_token = NULL WHERE id = 1 AND access_token = ?1").bind(token).run()
  .catch((err) => console.error("X sign-in: couldn't drop the refused access token:", err?.message ?? err));

// One post, and what its answer means for the engine (src/social-post.js).
async function send(env, token, text) {
  const res = await fetch(X_ENDPOINT, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(10000),
  });
  if (res.ok) {
    const body = await res.json().catch(() => null);
    return { ok: true, postId: body?.data?.id ?? null };
  }
  const detail = await res.text().catch(() => "");
  if (res.status === 403 && /duplicate/i.test(detail)) return { duplicate: true };
  const log = `${res.status} ${detail.slice(0, 200)}`;
  // 401 (the access token), 402 (no API credits on X's pay-per-use plan), or a 403 whose problem type
  // is about the app or account rather than this post, fails every item alike: stop this run. Any
  // other 403 is a refusal of this item and counts toward its cap.
  if (res.status === 401 || res.status === 402 || (res.status === 403 && ACCOUNT_PROBLEMS.test(problemType(detail)))) {
    return { stop: true, drop: res.status === 401, log };
  }
  if (res.status === 429) {
    const reset = Number(res.headers.get("x-rate-limit-reset")) * 1000;
    return { wait: reset - Date.now(), log };
  }
  if (res.status >= 500) return { soon: true, log };
  return { refused: true, log };
}

const post = makePoster({
  name: "X",
  flag: "X_POST_ENABLED",
  posts: "x_posts",
  activation: "x_post_activation",
  migration: "0010_x_posts.sql",
  hasCredentials,
  blogText: blogPost,
  changelogText: changelogPost,
  accessToken: (env) => accessToken(env),
  dropAccessToken,
  send,
});

export const postNewToX = (env) => post(env, loadBlogPosts);
