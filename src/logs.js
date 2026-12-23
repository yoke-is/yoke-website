// App logs behind a secret link: the Yoke app's Copy logs posts the text it cleaned, and anyone with the
// link (a coding agent, with a plain GET) reads it at /logs/<token> for 7 days, or until the person
// deletes it. The client contract lives in README.md ("Log links").

import { gate, newToken, readJson } from "./tickets.js";
import { json, sha256Hex } from "./worker.js";

// Whether new links can be made. Off until the app release that makes them; links already made still open and delete.
export const NEW_LINKS = false;
export const MAX_LOG = 64 * 1024;   // bytes of text
export const LIVE_LINKS = 20;       // live links one sender (IP hash) can have
// Links stored at once from everyone. A row is at most about 88 KB, so this is about 180 MB of the database
// that also holds the waitlist and the support tickets.
export const STORED_LINKS = 2000;
const KEEP = 7 * 86400e3;
const SITE = "https://yoke.is";
const TOKEN = /^[0-9a-f]{48}$/;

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

export async function handleMakeLog(request, env, on = NEW_LINKS, recoverable = false) {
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
      if (!await env.DB.prepare("SELECT 1 FROM log_upload_cancellations WHERE delete_hash = ?1").bind(hash).first()) {
        return plain(request, 503, "Couldn't confirm deletion just now. Try again later.\n");
      }
      await env.DB.prepare("DELETE FROM logs WHERE delete_hash = ?1").bind(hash).run();
      // Idempotent: this also confirms there is nothing left when the upload never arrived.
      return plain(request, 200, "Deleted.\n");
    } catch {
      return plain(request, 503, "Couldn't delete the logs just now. Try again.\n");
    }
  }
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  if (!on) return json(503, { ok: false, error: "not_available_yet" });
  const g = await gate(request, env, "logs:");
  if (g.error) return g.error;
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
  const now = Date.now();
  const expires = new Date(now + KEEP).toISOString();
  try {
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await textKey(token), bytes));
    // The counts and the insert are one statement, so posts at the same moment can't all pass the check.
    const { meta } = await env.DB.prepare(
      `INSERT INTO logs (id, delete_hash, iv, text, ip_hash, created_at, expires_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE (SELECT count(*) FROM logs WHERE ip_hash = ?5 AND expires_at > ?6) < ?8
         AND (SELECT count(*) FROM logs) < ?9
         AND NOT EXISTS (SELECT 1 FROM log_upload_cancellations WHERE delete_hash = ?2 AND expires_at > ?6)`,
    ).bind(await rowId(token), hash, base64(iv), base64(sealed), g.ipHash,
      new Date(now).toISOString(), expires, LIVE_LINKS, STORED_LINKS).run();
    if (meta.changes !== 1) {
      if (await env.DB.prepare("SELECT 1 FROM log_upload_cancellations WHERE delete_hash = ?1 AND expires_at > ?2")
        .bind(hash, new Date(now).toISOString()).first()) return json(409, { ok: false, error: "upload_cancelled" });
      const { stored } = await env.DB.prepare("SELECT count(*) AS stored FROM logs").first();
      if (stored >= STORED_LINKS) {
        console.error(`log links are full: ${stored} stored`);
        return json(503, { ok: false, error: "links_full" });
      }
      return json(429, { ok: false, error: "too_many_links" });
    }
  } catch (err) {
    console.error("log link insert failed", String(err));
    return json(503, { ok: false, error: "unavailable" });
  }
  return json(200, { ok: true, url: `${SITE}/logs/${token}`, ...(deleteToken && { delete_token: deleteToken }), expires_at: expires });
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
