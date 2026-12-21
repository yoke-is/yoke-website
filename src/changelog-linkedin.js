// Posts the same updates as X (src/changelog-x.js) to Yoke's LinkedIn page: new blog posts alone,
// new changelog entries together. The shared engine (src/social-post.js) decides what and when; this
// file is what is LinkedIn's own: the post, the sign-in and LinkedIn's answers.
//
// LINKEDIN_POST_ENABLED picks the mode, as X_POST_ENABLED does; wrangler.toml ships it off. "true"
// posts given the LinkedIn app's client (LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET), a refresh token
// from the one-time sign-in (LINKEDIN_REFRESH_TOKEN, tools/linkedin-authorize.mjs) and the page
// (LINKEDIN_ORG_ID); without all four it is a dry run. Rows live in linkedin_posts and tokens in
// linkedin_oauth (migration 0012_linkedin.sql), never in logs.
//
// LinkedIn's Posts API doesn't read a link's page for its card, so each post carries the card itself:
// the link, a title and a description (no picture). Its text is "little text", where reserved
// characters are escaped.

import { makePoster } from "./social-post.js";
import { CHANGELOG_URL, blogPost, changelogPost, loadBlogPosts } from "./changelog-x.js";
import { sha256Hex } from "./x-oauth.js";

export const POSTS_URL = "https://api.linkedin.com/rest/posts";
export const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
export const AUTHORIZE_URL = "https://www.linkedin.com/oauth/v2/authorization";
export const SCOPES = ["w_organization_social"];
// The Marketing API version LinkedIn-Version names (YYYYMM). LinkedIn retires each about a year on.
const DEFAULT_VERSION = "202611";

// LinkedIn's little text reserves these characters, used or not; each is escaped with a backslash.
export const littleText = (s) => s.replace(/[|{}@[\]()<>#\\*_~]/g, "\\$&");

// The X text is "line\n\nlink": LinkedIn shows the same line and puts the link in its card.
function split(text) {
  const cut = text.lastIndexOf("\n\n");
  return { commentary: text.slice(0, cut), url: text.slice(cut + 2) };
}

// What a post sends, frozen as JSON so a retry repeats it exactly.
export const blogText = (p) => JSON.stringify({ ...split(blogPost(p)), title: p.title, description: "The Yoke blog" });
export function changelogText(entries) {
  const { commentary, url } = split(changelogPost(entries));
  const one = url !== CHANGELOG_URL;
  return JSON.stringify({ commentary, url, title: one ? entries[0].title : "What's new in Yoke", description: one ? "The Yoke changelog" : `${entries.length} changes to Yoke` });
}

const hasCredentials = (env) => Boolean(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET && env.LINKEDIN_REFRESH_TOKEN && env.LINKEDIN_ORG_ID);

export class TokenError extends Error {
  constructor(status, code) {
    super(`LinkedIn token request failed: ${status}${code ? ` ${code}` : ""}`);
    this.status = status;
    this.code = code;
  }
}

// POST to LinkedIn's token endpoint, the client's id and secret in the form. Errors carry the
// status and LinkedIn's error code only, never a token.
export async function tokenRequest(params, { clientId, clientSecret }) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.access_token !== "string") {
    throw new TokenError(res.status, typeof body?.error === "string" ? body.error.replace(/[^\w.-]/g, "").slice(0, 60) : "");
  }
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
    expiresIn: Number(body.expires_in) > 0 ? Number(body.expires_in) : 60 * 24 * 60 * 60,
  };
}

const EARLY = 60 * 60 * 1000;         // refresh an access token this long before it expires
const readTokens = (env) => env.DB.prepare("SELECT seed, refresh_token, access_token, access_expires_at FROM linkedin_oauth WHERE id = 1").first();

// An access token for posting: the cached one while it lasts (LinkedIn's last 60 days), else a
// refresh. LinkedIn's refresh token lasts a year from the sign-in and may come back unchanged; any
// new one it returns is saved. `seed` ties the saved tokens to the LINKEDIN_REFRESH_TOKEN secret, so
// a new sign-in starts over from it.
export async function accessToken(env, now = Date.now()) {
  const seed = await sha256Hex(env.LINKEDIN_REFRESH_TOKEN);
  const stored = await readTokens(env);
  const row = stored?.seed === seed ? stored : null;
  if (row?.access_token && Date.parse(row.access_expires_at) - EARLY > now) return row.access_token;
  const used = row ? row.refresh_token : env.LINKEDIN_REFRESH_TOKEN;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: used }, { clientId: env.LINKEDIN_CLIENT_ID, clientSecret: env.LINKEDIN_CLIENT_SECRET });
  const at = new Date(now).toISOString(), expires = new Date(now + t.expiresIn * 1000).toISOString();
  await env.DB.prepare("INSERT INTO linkedin_oauth (id, seed, refresh_token, access_token, access_expires_at, updated_at) VALUES (1, ?1, ?2, ?3, ?4, ?5) " +
    "ON CONFLICT (id) DO UPDATE SET seed = excluded.seed, refresh_token = excluded.refresh_token, access_token = excluded.access_token, " +
    "access_expires_at = excluded.access_expires_at, updated_at = excluded.updated_at")
    .bind(seed, t.refreshToken ?? used, t.accessToken, expires, at).run()
    .catch((err) => console.error("LinkedIn sign-in: couldn't save the tokens; the next run refreshes again:", err?.message ?? err));
  return t.accessToken;
}

const dropAccessToken = (env, token) => env.DB.prepare("UPDATE linkedin_oauth SET access_token = NULL WHERE id = 1 AND access_token = ?1").bind(token).run()
  .catch((err) => console.error("LinkedIn sign-in: couldn't drop the refused access token:", err?.message ?? err));

export function postBody(env, text) {
  const p = JSON.parse(text);
  return {
    author: `urn:li:organization:${env.LINKEDIN_ORG_ID}`,
    commentary: littleText(p.commentary),
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    content: { article: { source: p.url, title: p.title, description: p.description } },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
}

async function send(env, token, text) {
  const res = await fetch(POSTS_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "linkedin-version": env.LINKEDIN_VERSION || DEFAULT_VERSION,
      "x-restli-protocol-version": "2.0.0",
    },
    body: JSON.stringify(postBody(env, text)),
    signal: AbortSignal.timeout(10000),
  });
  if (res.ok) return { ok: true, postId: res.headers.get("x-restli-id") };
  const detail = await res.text().catch(() => "");
  const log = `${res.status} ${detail.slice(0, 200)}`;
  if ((res.status === 409 || res.status === 422) && /duplicate/i.test(detail)) return { duplicate: true };
  // 401: the access token; 403: the app or the signed-in member can't post for the page; 426: a
  // retired LinkedIn-Version. Each fails every item alike: wait a run.
  if (res.status === 426) return { stop: true, log: `${log} (LinkedIn retired LINKEDIN_VERSION ${env.LINKEDIN_VERSION || DEFAULT_VERSION}: set a current one in wrangler.toml)` };
  if (res.status === 401 || res.status === 403) return { stop: true, drop: res.status === 401, log };
  if (res.status === 429) return { wait: 0, log };
  if (res.status === 409 || res.status >= 500) return { soon: true, log };
  return { refused: true, log };
}

const post = makePoster({
  name: "LinkedIn",
  flag: "LINKEDIN_POST_ENABLED",
  posts: "linkedin_posts",
  activation: "linkedin_post_activation",
  migration: "0012_linkedin.sql",
  hasCredentials,
  blogText,
  changelogText,
  // A dry run shows the post as it would read on LinkedIn: the line, then the card.
  preview: (text) => { const p = JSON.parse(text); return `${p.commentary}\n\n[card] ${p.title}: ${p.description} (${p.url})`; },
  accessToken: (env) => accessToken(env),
  dropAccessToken,
  send,
});

export const postNewToLinkedIn = (env) => post(env, loadBlogPosts);
