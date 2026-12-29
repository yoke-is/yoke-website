// The customer success group (migrations/0014_cs_members.sql): the accounts that answer support. The
// server alone decides who is in it, on every call; only the admin API, behind ADMIN_TOKEN, changes it.
// Apps and pages see members by handle and name only.

import { json, normalizeEmail } from "./worker.js";
import { SITE_ORIGIN, accountLimit, signedIn, trustedIssuers } from "./identity.js";
import { isAdmin, newToken, readJson, ticketUrl } from "./tickets.js";

const NAME_MAX = 40;
/** The most tickets one list answers, newest change first. */
export const MY_TICKETS_MAX = 100;
/** The most verified addresses one account's list matches older tickets by. */
const ADDRESSES_MAX = 20;
const addressesOf = (signed) =>
  [...new Set([signed.email, ...(signed.emails ?? [])].map(normalizeEmail).filter(Boolean))].slice(0, ADDRESSES_MAX);

/**
 * Whose a ticket is: the signed-in account's are those made from it, and those made signed out (before
 * tickets kept an account) to an address Clerk verified as theirs. A ticket made from another account is
 * never theirs, even at an address they share. One [condition, ...values] for the account and one for
 * each address: a ticket that meets any of them is theirs, and none meets two.
 */
const ownedBy = (signed) => [
  ["issuer = ? AND user_id = ?", signed.issuer, signed.user],
  ...addressesOf(signed).map((a) => ["user_id IS NULL AND email = ?", a]),
];

/**
 * The signed-in account's tickets (ownedBy). Each comes with its secret link, which its address was
 * already mailed. The account and each address are read apart, each from an index in the order shown,
 * so none reads more tickets than the list may show.
 */
export async function myTickets(env, signed) {
  const lists = await env.DB.batch(ownedBy(signed).map(([where, ...args]) => env.DB.prepare(
    `SELECT id, token, subject, status, type, created_at, updated_at, user_id FROM tickets
     WHERE ${where} ORDER BY updated_at DESC, id DESC LIMIT ${MY_TICKETS_MAX + 1}`,
  ).bind(...args)));
  const rows = lists.flatMap((l) => l.results)
    .sort((a, b) => (a.updated_at === b.updated_at ? b.id - a.id : a.updated_at < b.updated_at ? 1 : -1));
  return {
    // signed_in false: matched by address, so whoever typed it may not be them.
    tickets: rows.slice(0, MY_TICKETS_MAX).map((t) => ({ number: t.id, subject: t.subject, status: t.status, type: t.type, created_at: t.created_at, updated_at: t.updated_at, url: ticketUrl(t.token), signed_in: t.user_id !== null })),
    more: rows.length > MY_TICKETS_MAX,
  };
}

/**
 * POST /api/support/replace-link {number}: gives one of the caller's tickets (ownedBy) a new
 * secret link and answers it; the old one finds nothing from then on. The old link isn't proof enough to
 * ask: whoever it was shared with could take the ticket from the person who filed it.
 */
async function replaceLink(request, env) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  const { signed: account, error: signedOut } = await signedIn(request, env);
  if (signedOut) return signedOut;
  const over = await accountLimit(env, account, "TICKETS_RL", "link:");
  if (over) return over;
  const { body, error } = await readJson(request);
  if (error) return json(error[0], { ok: false, error: error[1] });
  if (!Number.isSafeInteger(body.number) || body.number < 1) return json(400, { ok: false, error: "invalid_number" });
  const { signed, error: refused } = await signedIn(request, env, { profile: true });
  if (refused) return refused;
  const owned = ownedBy(signed);
  const ticket = await env.DB.prepare(
    `UPDATE tickets SET token = ? WHERE id = ? AND (${owned.map(([where]) => `(${where})`).join(" OR ")}) RETURNING token`,
  ).bind(newToken(), body.number, ...owned.flatMap(([, ...args]) => args)).first();
  return ticket ? json(200, { ok: true, url: ticketUrl(ticket.token) }) : json(404, { ok: false, error: "not_found" });
}

/** The most waiting tickets, and the most replies, one read of the updates answers, newest message first. */
export const UPDATES_MAX = 100;
/** The most of an account's own tickets one read looks through for replies, newest change first. */
export const UPDATES_LOOK = 500;
/** How long a reply stays in the updates of the person who asked. */
const REPLY_DAYS = 30;
const EXCERPT = 300;

/**
 * What the signed-in account hasn't answered yet, for the app's Inbox. A member of the group gets every
 * ticket waiting on support, as its page in the queue; anyone gets support's newest reply on a ticket made
 * from their account, as its secret link. One entry per ticket, at its newest message: `message` grows with
 * each one, so an app that keeps the last id it showed shows each once. A ticket another member answered
 * is no longer waiting, so it leaves everyone's. Replies on tickets made signed out go by email alone.
 * more: some were left out, or the account has more changed tickets than one read looks through.
 */
export async function ticketUpdates(env, signed) {
  const me = await memberFor(env, signed);
  const newest = (role) => `m.id = (SELECT MAX(id) FROM ticket_messages WHERE ticket_id = t.id${role ? ` AND role = '${role}'` : ""})`;
  const columns = `t.id, t.token, t.subject, m.id AS message, substr(m.body, 1, ${EXCERPT}) AS body, m.created_at`;
  const waiting = me ? (await env.DB.prepare(
    `SELECT ${columns}, NOT EXISTS (SELECT 1 FROM ticket_messages e WHERE e.ticket_id = t.id AND e.id != m.id) AS first
     FROM tickets t JOIN ticket_messages m ON ${newest("user")}
     WHERE t.status = 'awaiting_support' ORDER BY m.id DESC LIMIT ?1`,
  ).bind(UPDATES_MAX + 1).all()).results : [];
  // A reply changes its ticket, so one still shown is on a ticket that changed since.
  const since = new Date(Date.now() - REPLY_DAYS * 86400e3).toISOString();
  const changed = "FROM tickets WHERE issuer = ?1 AND user_id = ?2 AND updated_at > ?3 ORDER BY updated_at DESC, id DESC";
  // A member who answered their own ticket isn't told about it.
  const [{ results: replies }, { results: beyond }] = await env.DB.batch([
    env.DB.prepare(
      `SELECT ${columns} FROM (SELECT id, token, subject ${changed} LIMIT ${UPDATES_LOOK}) t JOIN ticket_messages m ON ${newest()}
       WHERE m.role = 'admin' AND m.created_at > ?3 AND m.author IS NOT ?4 ORDER BY m.id DESC LIMIT ?5`,
    ).bind(signed.issuer, signed.user, since, me?.handle ?? "", UPDATES_MAX + 1),
    env.DB.prepare(`SELECT 1 ${changed} LIMIT 1 OFFSET ${UPDATES_LOOK}`).bind(signed.issuer, signed.user, since),
  ]);
  const entry = (t, kind, url) => ({ number: t.id, kind, subject: t.subject, message: t.message, body: t.body, created_at: t.created_at, url });
  // Each kind has its own cap, so a long queue never hides a reply to the member's own ticket.
  const all = [
    ...waiting.slice(0, UPDATES_MAX).map((t) => entry(t, t.first ? "new" : "message", `${SITE_ORIGIN}/admin#t${t.id}`)),
    ...replies.slice(0, UPDATES_MAX).map((t) => entry(t, "reply", ticketUrl(t.token))),
  ].sort((a, b) => b.message - a.message);
  const seen = new Set();
  return {
    member: Boolean(me),
    // new: nobody has written since it was made. message: the person wrote again. reply: support answered.
    // A member's own ticket, answered and then put back to waiting, is in both lists: its newest message wins.
    tickets: all.filter((t) => !seen.has(t.number) && seen.add(t.number)),
    more: waiting.length > UPDATES_MAX || replies.length > UPDATES_MAX || beyond.length > 0,
  };
}

/** The member row for a signed-in account, or null. */
export const memberFor = (env, signed) =>
  env.DB.prepare("SELECT handle, name FROM cs_members WHERE issuer = ?1 AND user_id = ?2").bind(signed.issuer, signed.user).first();

const newHandle = () => `cs_${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;

// GET /api/support/me: whether the caller is in the group. GET /api/support/team: who is, for @mention.
// GET /api/support/my-tickets: the caller's own tickets (myTickets).
// GET /api/support/ticket-updates: tickets waiting on the caller or answered for them (ticketUpdates).
// POST /api/support/replace-link: a new secret link for one of them (replaceLink).
// Known limit: me and team check the token, not Clerk's profile, so a banned account answers until its token expires.
export async function handleSupport(request, env, url) {
  const p = url.pathname;
  if (p === "/api/support/replace-link") return replaceLink(request, env);
  if (!["me", "team", "my-tickets", "ticket-updates"].some((x) => p === `/api/support/${x}`)) return json(404, { ok: false, error: "not_found" });
  if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
  const mine = p === "/api/support/my-tickets";
  const news = p === "/api/support/ticket-updates";
  const { signed, error } = await signedIn(request, env);
  if (error) return error;
  // Before the profile, which is a call to Clerk, and before any table.
  const over = mine || news ? await accountLimit(env, signed, "ACCOUNT_RL", "") : null;
  if (over) return over;
  if (mine) {
    const { signed: person, error: refused } = await signedIn(request, env, { profile: true });
    return refused ?? json(200, { ok: true, ...(await myTickets(env, person)) });
  }
  if (news) {
    const updates = await ticketUpdates(env, signed);
    // Apps poll this, so Clerk's profile is read only when there is something to hand over: a banned,
    // locked or deleted account gets no ticket's words and no link.
    const { error: refused } = updates.tickets.length ? await signedIn(request, env, { profile: true }) : {};
    return refused ?? json(200, { ok: true, ...updates });
  }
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
    // By the row, not D1's count, which takes in the conversations deleted with the member.
    const removed = await env.DB.prepare("DELETE FROM cs_members WHERE handle = ?1 RETURNING handle").bind(m[1]).first();
    return json(removed ? 200 : 404, removed ? { ok: true } : { ok: false, error: "not_found" });
  }
  return json(405, { ok: false, error: "method_not_allowed" });
}
