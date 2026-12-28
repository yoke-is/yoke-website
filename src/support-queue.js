// The support queue for the customer success group (yoke.is/admin): every ticket, those waiting on
// support first, and a member's reply and status change. Each call checks, on the server, that the
// signed-in account is in cs_members now (src/support.js memberFor); nothing is cached, so removing a
// member takes effect on their next call. A member answers as Yoke: the submitter sees "Yoke" and gets
// the reply by email, as from the ADMIN_TOKEN API, and the reply records the member's handle.

import { json } from "./worker.js";
import { signedIn } from "./identity.js";
import { memberFor } from "./support.js";
import { addMessage, hasPicture, mailReply, notFound, pictureOf, readJson, readMessage, setStatus, STATUSES, thread, ticketById } from "./tickets.js";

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
 * For a member the relay reads the account's profile too, so a banned, locked or deleted one is refused.
 */
async function member(request, env) {
  const { signed, error } = await signedIn(request, env);
  if (error) return { error };
  const outsider = { error: json(403, { ok: false, error: "not_a_member" }) };
  if (!(await memberFor(env, signed))) return outsider;
  const { error: refused } = await signedIn(request, env, { profile: true });
  if (refused) return { error: refused };
  // Again, since they may have been removed while the profile was read.
  const m = await memberFor(env, signed);
  return m ? { member: m } : outsider;
}

// When a ticket waiting on support began to wait: the person's first message since support last replied
// or took it out of waiting without a reply, so writing again doesn't cost them their place. Anything
// else waits since its last change.
const WAITING_SINCE = `CASE status WHEN 'awaiting_support' THEN COALESCE((
  SELECT MIN(m.created_at) FROM ticket_messages m WHERE m.ticket_id = tickets.id AND m.role = 'user' AND m.id > MAX(COALESCE((
    SELECT MAX(a.id) FROM ticket_messages a WHERE a.ticket_id = tickets.id AND a.role = 'admin'), 0), COALESCE(tickets.handled_to, 0))
), updated_at) ELSE updated_at END`;

// Waiting on support first, then waiting on the person, each longest-waiting first; resolved ones
// newest first. The secret link's token and the sender's IP hash never leave here. Always read from the
// top, `pages` pages at once: tickets move as people write and members answer, so a page read on its own
// could miss one that had moved ahead of it.
async function queue(env, view, pages) {
  const limit = pages * QUEUE_PAGE;
  const statuses = VIEWS[view];
  const rows = (await env.DB.prepare(
    `SELECT id, email, subject, status, source, type, created_at, updated_at,
       CASE status WHEN 'awaiting_support' THEN ${WAITING_SINCE} END AS waiting_since FROM tickets
     WHERE status IN (SELECT value FROM json_each(?1))
     ORDER BY CASE status WHEN 'awaiting_support' THEN 0 WHEN 'awaiting_user' THEN 1 ELSE 2 END,
       CASE WHEN status = 'resolved' THEN NULL ELSE ${WAITING_SINCE} END ASC, updated_at DESC, id
     LIMIT ?2`,
  ).bind(JSON.stringify(statuses), limit + 1).all()).results;
  return { tickets: rows.slice(0, limit), more: rows.length > limit };
}

async function ticketWithThread(env, t) {
  const { token, ip_hash, user_id, issuer, acked, handled_to, handled_before, ...ticket } = t;
  return { ...ticket, signed_in: Boolean(user_id), picture: await hasPicture(env, t.id), ...(await thread(env, t.id, { authors: true })) };
}

/** /api/support/queue and /api/support/tickets/<id>[/messages or /picture], for members of the group only. */
export async function handleSupportQueue(request, env, ctx, path) {
  const who = await member(request, env);
  if (who.error) return who.error;
  if (path === "/queue") {
    if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
    const params = new URL(request.url).searchParams;
    const view = params.get("status") || "open";
    if (!Object.hasOwn(VIEWS, view)) return json(400, { ok: false, error: "invalid_status" });
    const pages = params.get("pages") ?? "1";
    if (!/^[1-9]\d{0,3}$/.test(pages)) return json(400, { ok: false, error: "invalid_pages" });
    return json(200, { ok: true, view, ...(await queue(env, view, Number(pages))) });
  }
  const m = /^\/tickets\/([1-9]\d{0,15})(\/messages|\/picture)?$/.exec(path);
  if (!m) return json(404, { ok: false, error: "not_found" });
  const t = await ticketById(env, Number(m[1]));
  if (!t) return notFound();
  if (m[2] === "/picture") {
    return request.method === "GET" ? pictureOf(env, t.id) : json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
  }
  if (m[2]) {
    if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
    const { message, error } = await readMessage(request);
    if (error) return error;
    const { status, token, error: refused } = await addMessage(env, t, "admin", message, new Date(), who.member.handle);
    if (refused) return refused;
    mailReply(env, ctx, { ...t, token }, message);
    return json(200, { ok: true, status });
  }
  if (request.method === "GET") return json(200, { ok: true, ticket: await ticketWithThread(env, t) });
  if (request.method === "PATCH") {
    const { body, error } = await readJson(request);
    if (error) return json(error[0], { ok: false, error: error[1] });
    if (!STATUSES.includes(body.status)) return json(400, { ok: false, error: "invalid_status" });
    if (!(await setStatus(env, t, body.status))) return notFound();
    return json(200, { ok: true, status: body.status });
  }
  return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET, PATCH" });
}

/** Whether a path under /api/support belongs here. */
export const isQueuePath = (path) => path === "/queue" || path.startsWith("/tickets/");
