// The support queue for the customer success group (yoke.is/admin): every ticket, those waiting on
// support first, and a member's reply and status change. Each call checks, on the server, that the
// signed-in account is in cs_members now (src/support.js memberFor); nothing is cached, so removing a
// member takes effect on their next call. A member answers as Yoke: the submitter sees "Yoke" and gets
// the reply by email, as from the ADMIN_TOKEN API, and the reply records the member's handle.

import { json } from "./worker.js";
import { signedIn } from "./identity.js";
import { memberFor } from "./support.js";
import { STATUSES, addMessage, mailReply, readJson, readMessage, setStatus } from "./tickets.js";

export const QUEUE_PAGE = 200;

// The queue's views: open (the default) is everything not resolved.
const VIEWS = {
  open: ["awaiting_support", "awaiting_user"],
  awaiting_support: ["awaiting_support"],
  awaiting_user: ["awaiting_user"],
  resolved: ["resolved"],
};

/**
 * The calling member, or { error } for anyone else: 401 when not signed in, 403 when not a member.
 * The relay reads the account's profile too, so a banned, locked or deleted account is refused.
 */
async function member(request, env) {
  const { signed, error } = await signedIn(request, env, { profile: true });
  if (error) return { error };
  const m = await memberFor(env, signed);
  return m ? { member: m } : { error: json(403, { ok: false, error: "not_a_member" }) };
}

// When a ticket waiting on support began to wait: the person's first message since support last replied,
// so writing again doesn't cost them their place. Anything else waits since its last change.
const WAITING_SINCE = `CASE status WHEN 'awaiting_support' THEN COALESCE((
  SELECT MIN(m.created_at) FROM ticket_messages m WHERE m.ticket_id = tickets.id AND m.role = 'user' AND m.id > COALESCE((
    SELECT MAX(a.id) FROM ticket_messages a WHERE a.ticket_id = tickets.id AND a.role = 'admin'), 0)
), updated_at) ELSE updated_at END`;

// Waiting on support first, then waiting on the person, each longest-waiting first; resolved ones
// newest first. The secret link's token and the sender's IP hash never leave here.
// `next` is where this page ended in that order (null on the last page), and `after` starts the next one
// there. It is a place rather than a count, so answering tickets on one page skips none on the next.
async function queue(env, view, after) {
  const rows = (await env.DB.prepare(
    `SELECT * FROM (
       SELECT id, email, subject, status, source, created_at, updated_at,
         CASE status WHEN 'awaiting_support' THEN 0 WHEN 'awaiting_user' THEN 1 ELSE 2 END AS place,
         CASE WHEN status = 'resolved' THEN '' ELSE ${WAITING_SINCE} END AS since
       FROM tickets WHERE status IN (SELECT value FROM json_each(?1)))
     WHERE ?3 IS NULL OR (place, since) > (?3, ?4)
       OR ((place, since) = (?3, ?4) AND (updated_at < ?5 OR (updated_at = ?5 AND id > ?6)))
     ORDER BY place, since, updated_at DESC, id
     LIMIT ?2`,
  ).bind(JSON.stringify(VIEWS[view]), QUEUE_PAGE + 1, ...(after ?? [null, null, null, null])).all()).results;
  const more = rows.length > QUEUE_PAGE;
  const last = rows[QUEUE_PAGE - 1];
  return {
    tickets: rows.slice(0, QUEUE_PAGE).map(({ place, since, ...ticket }) => ticket),
    more,
    next: more ? JSON.stringify([last.place, last.since, last.updated_at, last.id]) : null,
  };
}

// A page's `next`, back from the browser: its four values, or null when it isn't one.
function readPlace(text) {
  let v;
  try { v = JSON.parse(text); } catch { return null; }
  const ok = Array.isArray(v) && v.length === 4 && Number.isSafeInteger(v[0]) && typeof v[1] === "string" &&
    typeof v[2] === "string" && Number.isSafeInteger(v[3]);
  return ok ? v : null;
}

async function ticketWithThread(env, t) {
  const messages = (await env.DB.prepare(
    `SELECT m.role, m.body, m.created_at, c.name AS author_name FROM ticket_messages m
     LEFT JOIN cs_members c ON c.handle = m.author WHERE m.ticket_id = ?1 ORDER BY m.id`,
  ).bind(t.id).all()).results;
  const { token, ip_hash, user_id, issuer, acked, ...ticket } = t;
  return { ...ticket, signed_in: Boolean(user_id), messages };
}

/** /api/support/queue and /api/support/tickets/<id>[/messages], for members of the group only. */
export async function handleSupportQueue(request, env, ctx, path) {
  const who = await member(request, env);
  if (who.error) return who.error;
  if (path === "/queue") {
    if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
    const params = new URL(request.url).searchParams;
    const view = params.get("status") || "open";
    if (!Object.hasOwn(VIEWS, view)) return json(400, { ok: false, error: "invalid_status" });
    const after = params.has("after") ? readPlace(params.get("after")) : null;
    if (params.has("after") && !after) return json(400, { ok: false, error: "invalid_after" });
    return json(200, { ok: true, view, ...(await queue(env, view, after)) });
  }
  const m = /^\/tickets\/([1-9]\d{0,15})(\/messages)?$/.exec(path);
  if (!m) return json(404, { ok: false, error: "not_found" });
  const t = await env.DB.prepare("SELECT * FROM tickets WHERE id = ?1").bind(Number(m[1])).first();
  if (!t) return json(404, { ok: false, error: "not_found" });
  if (m[2]) {
    if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
    const { message, error } = await readMessage(request);
    if (error) return error;
    const status = await addMessage(env, t, "admin", message, new Date(), who.member.handle);
    mailReply(env, ctx, t, message);
    return json(200, { ok: true, status });
  }
  if (request.method === "GET") return json(200, { ok: true, ticket: await ticketWithThread(env, t) });
  if (request.method === "PATCH") {
    const { body, error } = await readJson(request);
    if (error) return json(error[0], { ok: false, error: error[1] });
    if (!STATUSES.includes(body.status)) return json(400, { ok: false, error: "invalid_status" });
    await setStatus(env, t, body.status);
    return json(200, { ok: true, status: body.status });
  }
  return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET, PATCH" });
}

/** Whether a path under /api/support belongs here. */
export const isQueuePath = (path) => path === "/queue" || path.startsWith("/tickets/");
