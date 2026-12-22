// The customer success group (migrations/0014_cs_members.sql): the accounts that answer support. The
// server alone decides who is in it, on every call; only the admin API, behind ADMIN_TOKEN, changes it.
// Apps and pages see members by handle and name only.

import { json, normalizeEmail } from "./worker.js";
import { signedIn, trustedIssuers } from "./identity.js";
import { isAdmin, ticketUrl } from "./tickets.js";

const NAME_MAX = 40;
/** The most tickets one list answers, newest change first. */
export const MY_TICKETS_MAX = 100;
/** The most verified addresses one account's list matches older tickets by. */
const ADDRESSES_MAX = 20;

/**
 * The signed-in account's tickets: those made from it, and those made signed out (before tickets
 * kept an account) to an address Clerk verified as theirs. A ticket made from another account is
 * never theirs, even at an address they share. Each comes with its secret link, which its address
 * was already mailed.
 */
export async function myTickets(env, signed) {
  const addresses = [...new Set([signed.email, ...(signed.emails ?? [])].map(normalizeEmail).filter(Boolean))].slice(0, ADDRESSES_MAX);
  const byAddress = addresses.length ? ` OR (user_id IS NULL AND email IN (${addresses.map((_, i) => `?${i + 4}`).join(", ")}))` : "";
  const rows = (await env.DB.prepare(
    `SELECT id, token, subject, status, created_at, updated_at, user_id FROM tickets
     WHERE (issuer = ?1 AND user_id = ?2)${byAddress} ORDER BY updated_at DESC, id DESC LIMIT ?3`,
  ).bind(signed.issuer, signed.user, MY_TICKETS_MAX + 1, ...addresses).all()).results;
  return {
    // signed_in false: matched by address, so whoever typed it may not be them.
    tickets: rows.slice(0, MY_TICKETS_MAX).map((t) => ({ number: t.id, subject: t.subject, status: t.status, created_at: t.created_at, updated_at: t.updated_at, url: ticketUrl(t.token), signed_in: t.user_id !== null })),
    more: rows.length > MY_TICKETS_MAX,
  };
}

/** The member row for a signed-in account, or null. */
export const memberFor = (env, signed) =>
  env.DB.prepare("SELECT handle, name FROM cs_members WHERE issuer = ?1 AND user_id = ?2").bind(signed.issuer, signed.user).first();

const newHandle = () => `cs_${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;

// GET /api/support/me: whether the caller is in the group. GET /api/support/team: who is, for @mention.
// GET /api/support/my-tickets: the caller's own tickets (myTickets).
// Known limit: me and team check the token, not Clerk's profile, so a banned account answers until its token expires.
export async function handleSupport(request, env, url) {
  const p = url.pathname;
  if (p !== "/api/support/me" && p !== "/api/support/team" && p !== "/api/support/my-tickets") return json(404, { ok: false, error: "not_found" });
  if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
  const mine = p === "/api/support/my-tickets";
  const { signed, error } = await signedIn(request, env, { profile: mine });
  if (error) return error;
  if (mine) return json(200, { ok: true, ...(await myTickets(env, signed)) });
  if (p === "/api/support/me") {
    const m = await memberFor(env, signed);
    return json(200, m ? { ok: true, member: true, handle: m.handle, name: m.name } : { ok: true, member: false });
  }
  const members = (await env.DB.prepare("SELECT handle, name FROM cs_members ORDER BY added_at, handle").all()).results;
  return json(200, { ok: true, members });
}

// /api/admin/cs-members: GET lists, POST {issuer, user, name} adds (or renames) one, DELETE /<handle> removes one.
export async function handleAdminMembers(request, env, path) {
  if (!env.ADMIN_TOKEN) return json(503, { ok: false, error: "unavailable" });
  if (!isAdmin(request, env)) return json(401, { ok: false, error: "unauthorized" });
  if (path === "" && request.method === "GET") {
    const members = (await env.DB.prepare("SELECT handle, name, issuer, user_id, added_at FROM cs_members ORDER BY added_at, handle").all()).results;
    return json(200, { ok: true, members });
  }
  if (path === "" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { ok: false, error: "invalid_json" });
    }
    const issuer = typeof body?.issuer === "string" ? body.issuer.trim().replace(/\/+$/, "") : "";
    const user = typeof body?.user === "string" ? body.user.trim() : "";
    const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    if (!trustedIssuers(env).includes(issuer)) return json(400, { ok: false, error: "untrusted_issuer" });
    if (!/^user_\w+$/.test(user)) return json(400, { ok: false, error: "invalid_user" });
    if (!name || [...name].length > NAME_MAX || /[\p{Cc}\p{Cf}]/u.test(name)) return json(400, { ok: false, error: "invalid_name" });
    const row = await env.DB.prepare(
      `INSERT INTO cs_members (handle, issuer, user_id, name, added_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (issuer, user_id) DO UPDATE SET name = excluded.name RETURNING handle`,
    ).bind(newHandle(), issuer, user, name, new Date().toISOString()).first();
    return json(200, { ok: true, handle: row.handle });
  }
  const m = /^\/(cs_[0-9a-f]{16})$/.exec(path);
  if (m && request.method === "DELETE") {
    const { meta } = await env.DB.prepare("DELETE FROM cs_members WHERE handle = ?1").bind(m[1]).run();
    return json(meta.changes === 1 ? 200 : 404, meta.changes === 1 ? { ok: true } : { ok: false, error: "not_found" });
  }
  return json(405, { ok: false, error: "method_not_allowed" });
}
