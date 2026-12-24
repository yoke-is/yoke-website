// App logs behind a secret link: the Yoke app's Copy logs posts the text it cleaned, and anyone with the
// link (a coding agent, with a plain GET) reads it at /logs/<token> for 7 days, or until the person
// deletes it. Making one takes a sign-in, and the link belongs to that account; an admin can remove one
// link or all of an account's (/api/admin/logs). The client contract lives in README.md ("Log links").

import { accountLimit, signedIn } from "./identity.js";
import { gate, isAdmin, newToken, readJson } from "./tickets.js";
import { json, sendMail, sha256Hex } from "./worker.js";

export const MAX_LOG = 64 * 1024;   // bytes of text
export const LIVE_LINKS = 10;       // live links one account can have
// Links stored at once from everyone. A row is at most about 88 KB, so this is about 180 MB of the database
// that also holds the waitlist and the support tickets.
export const STORED_LINKS = 2000;
/** From this many links stored, whoever gets the support notices is mailed. */
export const WARN_LINKS = STORED_LINKS / 2;
const KEEP = 7 * 86400e3;
const SITE = "https://yoke.is";
const TOKEN = /^[0-9a-f]{48}$/;
// A link as pasted from a report: whatever follows the token, such as a full stop, is dropped.
const PASTED = new RegExp(`^[\\s<]*${SITE.replaceAll(".", "\\.")}/logs/([0-9a-f]{48})(?![0-9a-z])`, "i");

const base64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const unbase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// The row's id and the text's key both come from the link's token, each under its own label, so neither
// says anything about the other and the row alone can't open the text.
const rowId = (token) => sha256Hex(`yoke-logs-id:${token}`);
const deleteHash = (token) => sha256Hex(`yoke-logs-delete:${token}`);
async function textKey(token) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`yoke-logs-key:${token}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const plain = (request, status, text, extra = {}) =>
  new Response(request.method === "HEAD" ? null : text, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow, noarchive",
      "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox", ...extra,
    },
  });
const nothing = (request) => plain(request, 404, "No logs here. The link may have expired, been deleted, or be missing its end.\n");

// Why this account can't store another link now, or null. Its own limit comes first: deleting a link helps
// there, and not when the site is full.
async function noRoom(env, { issuer, user }) {
  const { mine, stored } = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM logs WHERE issuer = ?1 AND user_id = ?2 AND expires_at > ?3) AS mine,
       (SELECT count(*) FROM logs) AS stored`,
  ).bind(issuer, user, new Date().toISOString()).first();
  if (mine >= LIVE_LINKS) return json(429, { ok: false, error: "too_many_links" });
  if (stored < STORED_LINKS) return null;
  console.error(`log links are full: ${stored} stored`);
  return json(503, { ok: false, error: "links_full" });
}

// Whether a delete under this hash came first, so an upload that arrives late isn't stored.
const cancelled = (env, hash) => env.DB.prepare("SELECT 1 FROM log_upload_cancellations WHERE delete_hash = ?1 AND expires_at > ?2")
  .bind(hash, new Date().toISOString()).first();

export async function handleMakeLog(request, env, { recoverable = false } = {}) {
  // An upload whose answer was lost still has its client-kept delete token, but no link URL.
  if (recoverable && request.method === "DELETE") {
    const bearer = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.get("authorization") || "")?.[1];
    if (!bearer) return nothing(request);
    const g = await gate(request, env, "log-deletes:");
    if (g.error) return g.error;
    try {
      const hash = await deleteHash(bearer);
      const now = Date.now();
      await env.DB.prepare("DELETE FROM log_upload_cancellations WHERE expires_at <= ?1").bind(new Date(now).toISOString()).run();
      // Record cancellation first, so a POST still in flight cannot arrive after a successful delete.
      await env.DB.prepare(`INSERT OR IGNORE INTO log_upload_cancellations (delete_hash, expires_at)
        SELECT ?1, ?2 WHERE (SELECT count(*) FROM log_upload_cancellations) < ?3`)
        .bind(hash, new Date(now + KEEP).toISOString(), STORED_LINKS).run();
      await env.DB.prepare("DELETE FROM logs WHERE delete_hash = ?1").bind(hash).run();
      if (!await env.DB.prepare("SELECT 1 FROM log_upload_cancellations WHERE delete_hash = ?1").bind(hash).first()) {
        return plain(request, 503, "Couldn't confirm deletion just now. Try again later.\n");
      }
      // Idempotent: this also confirms there is nothing left when the upload never arrived.
      return plain(request, 200, "Deleted.\n");
    } catch (err) {
      console.error("log upload delete failed", String(err));
      return plain(request, 503, "Couldn't delete the logs just now. Try again.\n");
    }
  }
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: recoverable ? "POST, DELETE" : "POST" });
  // A secret, not a wrangler.toml var, so it can be turned on or off at once and a deploy leaves it as it is.
  if (env.LOG_LINKS !== "on") return json(503, { ok: false, error: "not_available_yet" });
  const g = await gate(request, env, "logs:");
  if (g.error) return g.error;
  const { signed, error: signedOut } = await signedIn(request, env);
  if (signedOut) return signedOut;
  const over = await accountLimit(env, signed, "TICKETS_RL", "logs-account:");
  if (over) return over;
  // JSON escapes can make a text up to six times longer than it is.
  const { body, error } = await readJson(request, 6 * MAX_LOG + 1024);
  if (error) return json(error[0], { ok: false, error: error[1] });
  if (typeof body.text !== "string" || !body.text.trim()) return json(400, { ok: false, error: "text_required" });
  if ((recoverable || body.delete_hash !== undefined) && (typeof body.delete_hash !== "string" || !/^[0-9a-f]{64}$/.test(body.delete_hash))) {
    return json(400, { ok: false, error: "bad_delete_hash" });
  }
  const bytes = new TextEncoder().encode(body.text);
  if (bytes.byteLength > MAX_LOG) return json(413, { ok: false, error: "too_large" });

  const token = newToken();
  const deleteToken = body.delete_hash === undefined ? newToken() : null;
  const hash = body.delete_hash ?? await deleteHash(deleteToken);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    if (await cancelled(env, hash)) return json(409, { ok: false, error: "upload_cancelled" });
    const full = await noRoom(env, signed);
    if (full) return full;
    // Reading the profile is what refuses an account Clerk has banned, locked or deleted.
    const { error: refused } = await signedIn(request, env, { profile: true });
    if (refused) {
      if (refused.status !== 401) return refused;
      // The relay says the same of a sign-in that ran out since the first check, which still reads as signed out.
      return (await signedIn(request, env)).error ?? json(403, { ok: false, error: "account_not_allowed" });
    }
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await textKey(token), bytes));
    const now = Date.now();
    const expires = new Date(now + KEEP).toISOString();
    // The counts and the insert are one statement, so posts at the same moment can't all pass the check.
    const made = await env.DB.prepare(
      `INSERT INTO logs (id, delete_hash, iv, text, ip_hash, created_at, expires_at, issuer, user_id)
       SELECT ?1, ?2, ?3, ?4, '', ?5, ?6, ?7, ?8
       WHERE (SELECT count(*) FROM logs WHERE issuer = ?7 AND user_id = ?8 AND expires_at > ?5) < ?9
         AND (SELECT count(*) FROM logs) < ?10
         AND NOT EXISTS (SELECT 1 FROM log_upload_cancellations WHERE delete_hash = ?2 AND expires_at > ?5) RETURNING expires_at`,
    ).bind(await rowId(token), hash, base64(iv), base64(sealed), new Date(now).toISOString(),
      expires, signed.issuer, signed.user, LIVE_LINKS, STORED_LINKS).first();
    // The delete can also come after the check above.
    if (!made && await cancelled(env, hash)) return json(409, { ok: false, error: "upload_cancelled" });
    // Room can open up between the refused insert and this count; trying again then works.
    if (!made) return (await noRoom(env, signed)) ?? json(503, { ok: false, error: "unavailable" });
    return json(200, { ok: true, url: `${SITE}/logs/${token}`, ...(deleteToken && { delete_token: deleteToken }), expires_at: expires });
  } catch (err) {
    console.error("log link insert failed", String(err));
    return json(503, { ok: false, error: "unavailable" });
  }
}

// /api/admin/logs, for a link someone reports or an account that takes the room. GET lists every account that
// stores links, most first; there are at most STORED_LINKS. POST {url} says whose a link is and leaves it.
// DELETE removes {url}, one link; {issuer, user}, all of an account's; or {unowned: true}, those made before
// links had owners. The link is in the body, not the address, to stay out of request logs.
export async function handleAdminLogs(request, env) {
  if (!env.ADMIN_TOKEN) return json(503, { ok: false, error: "unavailable" });
  if (!isAdmin(request, env)) return json(401, { ok: false, error: "unauthorized" });
  if (!["GET", "POST", "DELETE"].includes(request.method)) return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET, POST, DELETE" });
  try {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT issuer, user_id AS user, count(*) AS links, sum(length(text)) AS size, min(created_at) AS oldest, max(created_at) AS newest
         FROM logs GROUP BY issuer, user_id ORDER BY links DESC, newest DESC`,
      ).all();
      return json(200, { ok: true, stored: results.reduce((n, a) => n + a.links, 0), room: STORED_LINKS, accounts: results });
    }
    const { body, error } = await readJson(request, 4096);
    if (error) return json(error[0], { ok: false, error: error[1] });
    const token = typeof body.url === "string" ? PASTED.exec(body.url)?.[1].toLowerCase() : null;
    const account = typeof body.issuer === "string" && body.issuer && typeof body.user === "string" && body.user;
    // Exactly one of the three, so a slip never removes more than was meant.
    if ([body.url !== undefined, body.issuer !== undefined || body.user !== undefined, body.unowned !== undefined].filter(Boolean).length !== 1
      || !(token || (request.method === "DELETE" && (account || body.unowned === true)))) {
      return json(400, { ok: false, error: request.method === "POST" ? "url_required" : "url_or_account_required" });
    }
    if (request.method === "POST") {
      const link = await env.DB.prepare("SELECT issuer, user_id AS user, created_at, expires_at FROM logs WHERE id = ?1").bind(await rowId(token)).first();
      return link ? json(200, { ok: true, ...link }) : json(404, { ok: false, error: "not_found" });
    }
    const [where, args] = token ? ["id = ?1", [await rowId(token)]]
      : account ? ["issuer = ?1 AND user_id = ?2", [body.issuer.replace(/\/+$/, ""), body.user]]
        : ["user_id IS NULL", []];
    const { results } = await env.DB.prepare(`DELETE FROM logs WHERE ${where} RETURNING issuer, user_id AS user`).bind(...args).all();
    if (!results.length) return json(404, { ok: false, error: "not_found" });
    return json(200, { ok: true, removed: results.length, ...(token && results[0]) });
  } catch (err) {
    console.error("log link admin failed", String(err));
    return json(503, { ok: false, error: "unavailable" });
  }
}

/**
 * Mails the support notices' address while log links take half their room or more, and again once it is full,
 * so someone can look first. The 15-minute cron asks. Resend drops a repeat of the same mail under the same
 * key for a day, so each goes once a day (UTC). For that the words must stay the same all day: no counts.
 */
export async function warnLogs(env, now = new Date()) {
  const { stored } = await env.DB.prepare("SELECT count(*) AS stored FROM logs").first();
  if (stored < WARN_LINKS) return null;
  const full = stored >= STORED_LINKS;
  return sendMail(env, {
    kind: "log_links", to: env.SUPPORT_NOTIFY || "hello@yoke.is", subject: full ? "Log links: storage is full" : "Log links: storage is over half full",
    text: `${full ? "Log links have filled their room on yoke.is, so no one can make a new one until some expire or are removed."
      : "Log links take half or more of their room on yoke.is. Once it is full, no one can make a new one."}

GET ${SITE}/api/admin/logs (needs ADMIN_TOKEN) lists which accounts store them. The README's "Log links" says how to remove an account's, and how to turn new links off.

This comes once a day until there is room.
`,
    idempotencyKey: `log-links-${full ? "full" : "half"}-${now.toISOString().slice(0, 10)}`, signal: AbortSignal.timeout(10000),
  });
}

export async function handleLog(request, env, url) {
  const token = url.pathname.slice("/logs/".length);
  if (!TOKEN.test(token)) return nothing(request);
  try {
    if (request.method === "DELETE") {
      const bearer = /^Bearer ([0-9a-f]{48})$/.exec(request.headers.get("authorization") || "")?.[1];
      if (!bearer) return nothing(request);
      const { meta } = await env.DB.prepare("DELETE FROM logs WHERE id = ?1 AND delete_hash = ?2")
        .bind(await rowId(token), await deleteHash(bearer)).run();
      return meta.changes === 1 ? plain(request, 200, "Deleted.\n") : nothing(request);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return plain(request, 405, "Method not allowed.\n", { allow: "GET, HEAD, DELETE" });
    const row = await env.DB.prepare("SELECT iv, text FROM logs WHERE id = ?1 AND expires_at > ?2")
      .bind(await rowId(token), new Date().toISOString()).first();
    if (!row) return nothing(request);
    const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unbase64(row.iv) }, await textKey(token), unbase64(row.text));
    return plain(request, 200, text);
  } catch (err) {
    console.error("log link failed", String(err));
    return plain(request, 503, "Couldn't reach the logs just now. Try again in a minute.\n");
  }
}

// Expired links already read as gone; this deletes their rows. Returns how many.
export async function purgeLogs(env, now = Date.now()) {
  await env.DB.prepare("DELETE FROM log_upload_cancellations WHERE expires_at <= ?1").bind(new Date(now).toISOString()).run();
  const { meta } = await env.DB.prepare("DELETE FROM logs WHERE expires_at <= ?1").bind(new Date(now).toISOString()).run();
  return meta.changes;
}
