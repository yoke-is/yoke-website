// Support tickets: /api/tickets (public, rate-limited), /api/admin/tickets (bearer ADMIN_TOKEN), and the
// daily retention purge.

import { json, normalizeEmail, sha256Hex, sendMail } from "./worker.js";
import { accountLimit, hasBearer, signedIn } from "./identity.js";
import { purgeMessages } from "./support-dm.js";
import { replyAddress } from "./ticket-email.js";

export const LIMITS = { body: 80 * 1024, subject: 200, message: 8000, diagnostics: 64 * 1024, short: 100, picture: 400 * 1024 };
// The storage limit, in bytes for all tickets together. Past `diagnostics` a new ticket is kept without its
// diagnostics; past `all`, new tickets and replies from people are refused.
export const STORE = { diagnostics: 100 * 1024 * 1024, all: 150 * 1024 * 1024 };
// One sender's share of it, at the same two steps: an account's tickets, or an address's made signed out.
export const SHARE = { diagnostics: 2 * 1024 * 1024, all: 3 * 1024 * 1024 };
// The storage limit for tickets' pictures, counted apart from the rest: everyone's together, and one account's.
// Past either, a new ticket is kept without its picture.
export const PICTURES = { all: 100 * 1024 * 1024, one: 10 * 1024 * 1024 };
// Only kinds a page shows as a plain picture: an SVG could hold a script.
const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
// What they take now, kept by triggers (migrations/0021_ticket_storage.sql).
const STORED = "(SELECT bytes FROM ticket_storage)";
// What one sender's tickets take, counted as those triggers do but without support's answers. account: whether
// they were signed in. The rest is SQL for what their tickets have in common.
const taken = (account, { user, issuer, address }) =>
  `(SELECT coalesce(sum(8192 + coalesce(octet_length(s.diagnostics), 0) +
     (SELECT coalesce(sum(2304 + octet_length(m.body)), 0) FROM ticket_messages m WHERE m.ticket_id = s.id AND m.role = 'user')), 0)
   FROM tickets s WHERE ${account ? `s.issuer = ${issuer} AND s.user_id = ${user}` : `s.ip_hash = ${address} AND s.user_id IS NULL`})`;
/** The most messages one ticket takes from its person, the first included. Support's aren't counted. */
export const PERSON_MESSAGES = 200;
/** The most messages reading a ticket gives, the newest, and the most bytes of their text. */
export const THREAD_MAX = 200;
export const THREAD_BYTES = 512 * 1024;
export const ACKS_PER_DAY = 3;
export const ADMIN_PAGE = 200;
export const STATUSES = ["awaiting_support", "awaiting_user", "resolved"];
const DAY = 86400e3;
const SITE = "https://yoke.is";
export const ticketUrl = (token) => `${SITE}/support/t/#${token}`;

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const str = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function readJson(request, max = LIMITS.body) {
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: [415, "json_required"] };
  }
  if (Number(request.headers.get("content-length")) > max) return { error: [413, "too_large"] };
  // Read with a running byte count, so a body sent without Content-Length can't be buffered past the cap.
  const chunks = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (let r; !(r = await reader.read()).done;) {
      size += r.value.byteLength;
      if (size > max) {
        await reader.cancel();
        return { error: [413, "too_large"] };
      }
      chunks.push(r.value);
    }
  }
  const bytes = new Uint8Array(size);
  chunks.reduce((at, c) => (bytes.set(c, at), at + c.byteLength), 0);
  try {
    const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return body && typeof body === "object" ? { body } : { error: [400, "invalid_json"] };
  } catch {
    return { error: [400, "invalid_json"] };
  }
}

// The address a limit counts by. One IPv6 customer usually has a whole /64 to pick addresses from, so those
// count as one; IPv4, also when written as IPv6 (::ffff:1.2.3.4), counts by the address.
export function sender(ip) {
  ip = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  if (!ip.includes(":")) return ip;
  const [left, right] = ip.split("::").map((part) => (part ? part.split(":") : []));
  const zeros = right ? Array(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  return `${[...left, ...zeros, ...(right ?? [])].slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

// The salted hash every public limit counts a request's sender by. Callers that store it check IP_SALT first.
export const senderHash = (request, env) =>
  sha256Hex(`${env.IP_SALT ?? ""}:${sender(request.headers.get("cf-connecting-ip") || "unknown")}`);

// Shared gate for the public routes: same-origin browsers only, salted hash of the sender's address (an IPv6
// one's /64), then the rate limit (`limiter`, its name in wrangler.toml; none if a copy of the site leaves it
// out), counted apart for each `scope`.
export async function gate(request, env, scope = "", limiter = "TICKETS_RL") {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return { error: json(403, { ok: false, error: "forbidden" }) };
  if (!env.IP_SALT) return { error: json(503, { ok: false, error: "unavailable" }) };
  const ipHash = await senderHash(request, env);
  if (env[limiter]) {
    const { success } = await env[limiter].limit({ key: scope + ipHash });
    if (!success) return { error: rateLimited() };
  }
  return { ipHash, ipKnown: Boolean(request.headers.get("cf-connecting-ip")) };
}

const rateLimited = () => json(429, { ok: false, error: "rate_limited" }, { "retry-after": "60" });

export const mail = (env, ctx, msg) =>
  ctx.waitUntil(sendMail(env, msg).catch((err) => console.error("ticket mail error", String(err))));

// For the log: which limit was reached, since only the first needs someone to make room.
const reached = (env, limit) => env.DB.prepare(`SELECT ${STORED} >= ?1 AS everyone`).bind(limit).first()
  .then((r) => (r.everyone ? "ticket storage" : "one sender's share of ticket storage"), () => "ticket storage or a sender's share");

const full = async (env) => {
  console.error(`${await reached(env, STORE.all)} is full: refused a ticket or reply`);
  return json(503, { ok: false, error: "tickets_full", email: "hello@yoke.is" });
};

export const notFound = () => json(404, { ok: false, error: "not_found" });

const notifyTo = (env) => env.SUPPORT_NOTIFY || "hello@yoke.is";

async function createTicket(request, env, ctx) {
  const g = await gate(request, env);
  if (g.error) return g.error;
  // Only a signed-in person's ticket takes a picture, so only theirs may be that long: the sign-in is checked
  // before any of the request is read. One that fails is refused rather than taken as signed out, so the app
  // never makes a ticket it then can't list.
  const signs = hasBearer(request);
  if (signs) {
    const { signed, error: signedOut } = await signedIn(request, env);
    if (signedOut) return signedOut;
    const over = await accountLimit(env, signed, "TICKETS_RL", "account:");
    if (over) return over;
  }
  const { body, error } = await readJson(request, LIMITS.body + (signs ? LIMITS.picture : 0));
  if (error) return json(error[0], { ok: false, error: error[1] });
  // Honeypot: the form hides this field from people, so a filled one is a bot. Pretend success.
  if (body.website) return json(200, { ok: true });

  // Signed in, the ticket belongs to that account and its replies go to the account's verified address
  // (its primary one, else another it verified), whatever address was typed; an account with no verified
  // address gets them at the typed one.
  let account = null;
  if (signs) {
    const who = await signedIn(request, env, { profile: true });
    if (who.error) return who.error;
    account = who.signed;
  }
  const email = account ? normalizeEmail(account.email || account.emails?.[0]) ?? normalizeEmail(body.email) : normalizeEmail(body.email);
  const subject = str(body.subject, LIMITS.subject);
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!email) return json(400, { ok: false, error: "invalid_email" });
  if (!subject || !message) return json(400, { ok: false, error: "subject_and_message_required" });
  if (message.length > LIMITS.message) return json(413, { ok: false, error: "message_too_long" });
  const diagnostics = typeof body.diagnostics === "string" ? body.diagnostics : null;
  if (diagnostics && diagnostics.length > LIMITS.diagnostics) return json(413, { ok: false, error: "diagnostics_too_long" });

  const type = body.type === "bug" ? "bug" : null;
  const picture = account && typeof body.picture === "string" ? body.picture : null;
  if (picture && picture.length > LIMITS.picture) return json(413, { ok: false, error: "picture_too_long" });
  if (picture && !PICTURE.test(picture)) return json(400, { ok: false, error: "invalid_picture" });

  const now = new Date();
  const token = newToken();
  let id, dropped, undrawn;
  try {
    // One batch is one transaction: the ticket never exists without its first message. The storage limits are
    // checked in the same statement as the insert.
    const own = taken(account, { user: "?10", issuer: "?11", address: "?8" });
    const [created, , drawn] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO tickets (token, email, subject, source, app_version, os, diagnostics, ip_hash, created_at, updated_at, user_id, issuer, type)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, CASE WHEN stored < ${STORE.diagnostics} AND own < ${SHARE.diagnostics} THEN ?7 END, ?8, ?9, ?9, ?10, ?11, ?12
         FROM (SELECT ${STORED} AS stored, ${own} AS own) WHERE stored < ${STORE.all} AND own < ${SHARE.all} RETURNING id, diagnostics IS NULL AS bare`,
      ).bind(token, email, subject, body.source === "app" ? "app" : "web", str(body.app_version, LIMITS.short),
        str(body.os, LIMITS.short), diagnostics, g.ipHash, now.toISOString(), account?.user ?? null, account?.issuer ?? null, type),
      env.DB.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) SELECT id, 'user', ?2, ?3 FROM tickets WHERE token = ?1")
        .bind(token, message, now.toISOString()),
      ...(picture ? [env.DB.prepare(
        `INSERT INTO ticket_pictures (ticket_id, size, data) SELECT id, ?2, ?3 FROM tickets WHERE token = ?1
           AND ?2 + (SELECT coalesce(sum(size), 0) FROM ticket_pictures) <= ${PICTURES.all}
           AND ?2 + (SELECT coalesce(sum(p.size), 0) FROM tickets t JOIN ticket_pictures p ON p.ticket_id = t.id WHERE t.issuer = ?4 AND t.user_id = ?5) <= ${PICTURES.one}
         RETURNING ticket_id`,
      ).bind(token, picture.length, picture, account.issuer, account.user)] : []),
    ]);
    if (!created.results.length) return full(env);
    id = created.results[0].id;
    dropped = Boolean(diagnostics && created.results[0].bare);
    if (dropped) console.error(`${await reached(env, STORE.diagnostics)} is nearly full: kept a ticket without its diagnostics`);
    undrawn = Boolean(picture && !drawn.results.length);
    if (undrawn) console.error("ticket pictures, or one account's share of them, are full: kept a ticket without its picture");
  } catch (err) {
    console.error("ticket insert failed", String(err));
    return json(503, { ok: false, error: "unavailable" });
  }

  const url = ticketUrl(token);
  mail(env, ctx, {
    kind: "ticket_new", to: notifyTo(env), reply_to: email, subject: `[Yoke ticket #${id}] ${subject}`,
    text: `New ${type ? `${type} ` : ""}ticket #${id} from ${email} (${body.source === "app" ? "app" : "web"}` +
      `${body.app_version ? `, ${str(body.app_version, LIMITS.short)}` : ""}${body.os ? `, ${str(body.os, LIMITS.short)}` : ""}).\n\n` +
      `${message}\n\n${dropped ? "There was no room to store the diagnostics.\n" : diagnostics ? `Diagnostics attached (${diagnostics.length} chars).\n` : ""}` +
      `${undrawn ? "There was no room to store the picture.\n" : picture ? "It has a picture: open the ticket to see it.\n" : ""}Thread: ${url}\n`,
  });
  // Confirmations go only to the submitter, at most ACKS_PER_DAY per address and per sender (IP hash) a day,
  // so the form can't be used to flood someone's inbox, even with a different +tag on each address.
  // Without a client IP (never on Cloudflare's edge) every sender would share one hash, so only the
  // per-address cap applies.
  // The count and the claim are one statement, so concurrent submissions can't all pass the check.
  const since = new Date(now - DAY).toISOString();
  const confirmation = Boolean(env.RESEND_API_KEY) && (await env.DB.prepare(
    `UPDATE tickets SET acked = 1 WHERE id = ?1 AND status <> 'deleted' AND
       (SELECT count(*) FROM tickets WHERE email = ?2 AND acked = 1 AND created_at > ?3) < ?4 AND
       (?6 = 0 OR (SELECT count(*) FROM tickets WHERE ip_hash = ?5 AND acked = 1 AND created_at > ?3) < ?4)`,
  ).bind(id, email, since, ACKS_PER_DAY, g.ipHash, g.ipKnown ? 1 : 0).run()).meta.changes === 1;
  if (confirmation) {
    const reply_to = await replyAddress(env, id);
    mail(env, ctx, {
      kind: "ticket_ack", to: email, subject: "We've got your ticket", ...(reply_to && { reply_to }),
      text: `Hi,\n\nThanks for writing in. We've got your ticket and a person will read it.\n\n` +
        (dropped ? "We had no room to store the log you attached, so it was left out. Everything else you sent was kept.\n\n" : "") +
        (undrawn ? "We had no room to store the picture you sent, so it was left out.\n\n" : "") +
        `${reply_to ? "Reply to this email to add to it, or see it" : "See it and reply"} here (keep this link private; anyone with it can read the ticket):\n${url}\n\n` +
        `If you didn't send this, ignore this email.\n\nYoke\n${SITE}\n`,
    });
  }
  return json(200, { ok: true, number: id, url, token, confirmation, ...(dropped && { diagnostics_dropped: true }), ...(undrawn && { picture_dropped: true }) });
}

// A ticket's newest messages, up to THREAD_MAX and THREAD_BYTES, oldest of them first; older: whether there
// are more before those. The sizes are added up first, so text that won't be given is never read. authors
// adds the name of the member who wrote each, for the group's own page only.
export async function thread(env, id, { authors = false } = {}) {
  const rows = (await env.DB.prepare(
    `SELECT m.role, m.body, m.created_at, n.found${authors ? ", c.name AS author_name" : ""} FROM
       (SELECT id, sum(size) OVER (ORDER BY id DESC) AS bytes, count(*) OVER () AS found FROM
         (SELECT id, octet_length(body) AS size FROM ticket_messages WHERE ticket_id = ?1 ORDER BY id DESC LIMIT ?2)) n
     JOIN ticket_messages m ON m.id = n.id ${authors ? "LEFT JOIN cs_members c ON c.handle = m.author" : ""}
     WHERE n.bytes <= ?3 ORDER BY n.id DESC`,
  ).bind(id, THREAD_MAX + 1, THREAD_BYTES).all()).results;
  const messages = rows.slice(0, THREAD_MAX).reverse().map(({ found, ...m }) => m);
  return { messages, older: (rows[0]?.found ?? 0) > messages.length };
}

// The tickets resolved before ?1.
const RESOLVED_BEFORE = "SELECT id FROM tickets WHERE status = 'resolved' AND resolved_at < ?1";
const cutoff90 = (now = Date.now()) => new Date(now - 90 * DAY).toISOString();
// A picture whose 90 days are up isn't given, though the daily purge may not have deleted it yet.
const KEPT = `FROM ticket_pictures WHERE ticket_id = ?2 AND ticket_id NOT IN (${RESOLVED_BEFORE} AND id = ?2)`;

/** Whether the ticket has a picture, for whoever then asks for it (pictureOf). */
export const hasPicture = async (env, id) =>
  Boolean(await env.DB.prepare(`SELECT 1 ${KEPT}`).bind(cutoff90(), id).first());

// Deletes the diagnostics and picture of each ticket whose 90 days were up by `cutoff`, or of ticket `id` alone. That
// runs before the ticket is reopened too: the purge would no longer see that they were.
const dropDue = (env, cutoff, id = null) => {
  const due = `(${RESOLVED_BEFORE}${id === null ? "" : " AND id = ?2"})`;
  return [
    `UPDATE tickets SET diagnostics = NULL WHERE diagnostics IS NOT NULL AND id IN ${due} RETURNING id`,
    `DELETE FROM ticket_pictures WHERE ticket_id IN ${due}`,
  ].map((sql) => env.DB.prepare(sql).bind(cutoff, ...(id === null ? [] : [id])));
};

/** The answer that gives a ticket's picture, as a data URL. */
export async function pictureOf(env, id) {
  const kept = await env.DB.prepare(`SELECT data ${KEPT}`).bind(cutoff90(), id).first();
  return kept ? json(200, { ok: true, picture: kept.data }) : notFound();
}

async function byToken(request, env) {
  const token = request.headers.get("x-ticket-token") || "";
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  return env.DB.prepare("SELECT * FROM tickets WHERE token = ?1").bind(token).first();
}

/** The ticket with this number, or null: a deleted one keeps its row (eraseTicket) but is gone for everyone.
 *  Diagnostics whose 90 days are up aren't given, like the picture. */
export async function ticketById(env, id) {
  const t = await env.DB.prepare("SELECT * FROM tickets WHERE id = ?1 AND status <> 'deleted'").bind(id).first();
  return t?.status === "resolved" && t.resolved_at < cutoff90() ? { ...t, diagnostics: null } : t;
}

// Adds a message: { status, token }, the ticket's new status and its secret link's token as it was saved, or
// { error }, the answer to give instead. A person's message is refused once the ticket has PERSON_MESSAGES of
// theirs, and while ticket storage, or the share of whoever made the ticket, is full; support's never is.
// Nobody's is kept on a ticket that was deleted since the caller read it.
// link: the token of the secret link the message came through, which must still be the ticket's as it is
// saved, since the person can replace it (src/support.js replaceLink).
// author: the customer success member's handle, for a reply sent from yoke.is/admin (src/support-queue.js).
export async function addMessage(env, ticket, role, body, now = new Date(), author = null, link = null) {
  const status = role === "admin" ? "awaiting_user" : "awaiting_support";
  // The inner LIMIT keeps the count short on a ticket that already has more.
  const fits = `(SELECT count(*) FROM (SELECT 1 FROM ticket_messages WHERE ticket_id = ?1 AND role = 'user' LIMIT ${PERSON_MESSAGES})) < ${PERSON_MESSAGES}`;
  const its = (column) => `(SELECT ${column} FROM tickets WHERE id = ?1)`;
  const own = taken(ticket.user_id, { user: its("user_id"), issuer: its("issuer"), address: its("ip_hash") });
  const open = `id = ?1 AND status <> 'deleted' AND (?2 IS NULL OR token = ?2)${role === "admin" ? "" : ` AND ${STORED} < ${STORE.all} AND ${own} < ${SHARE.all} AND ${fits}`}`;
  // The status before the message: it takes no space, so both statements see the same total.
  const [, , updated, added] = await env.DB.batch([
    ...dropDue(env, cutoff90(), ticket.id),
    env.DB.prepare(`UPDATE tickets SET status = ?3, updated_at = ?4, resolved_at = NULL WHERE ${open} RETURNING token`)
      .bind(ticket.id, link, status, now.toISOString()),
    env.DB.prepare(`INSERT INTO ticket_messages (ticket_id, role, body, created_at, author) SELECT id, ?3, ?4, ?5, ?6 FROM tickets WHERE ${open}`)
      .bind(ticket.id, link, role, body, now.toISOString(), author),
  ]);
  if (added.meta.changes) return { status, token: updated.results[0].token };
  const kept = await ticketById(env, ticket.id);
  if (!kept || (link !== null && kept.token !== link)) return { error: notFound() };
  const { room } = await env.DB.prepare(`SELECT ${fits} AS room`).bind(ticket.id).first();
  return { error: room ? await full(env) : json(409, { ok: false, error: "ticket_full", email: "hello@yoke.is" }) };
}

export const readMessage = async (request) => {
  const { body, error } = await readJson(request);
  if (error) return { error: json(error[0], { ok: false, error: error[1] }) };
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return { error: json(400, { ok: false, error: "message_required" }) };
  if (message.length > LIMITS.message) return { error: json(413, { ok: false, error: "message_too_long" }) };
  return { message };
};

// The secret-link thread: GET reads it, POST adds the submitter's reply. The token travels in a header,
// never in the URL, so it stays out of logs; the page keeps it in the fragment for the same reason.
// picture: asked for the ticket's picture (GET only) in place of its thread.
async function handleThread(request, env, ctx, picture = false) {
  if (request.method === "GET") {
    const g = await gate(request, env, "", "THREAD_RL");
    if (g.error) return g.error;
    // Counted for the ticket too, whoever reads it.
    const key = `ticket:${await sha256Hex(request.headers.get("x-ticket-token") || "")}`;
    if (env.THREAD_RL && !(await env.THREAD_RL.limit({ key })).success) return rateLimited();
    const t = await byToken(request, env);
    if (!t) return json(404, { ok: false, error: "not_found" });
    if (picture) return pictureOf(env, t.id);
    return json(200, { ok: true, ticket: { id: t.id, subject: t.subject, status: t.status, type: t.type, created_at: t.created_at, picture: await hasPicture(env, t.id),
      ...(await thread(env, t.id)) } });
  }
  if (picture || request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: picture ? "GET" : "GET, POST" });
  const g = await gate(request, env);
  if (g.error) return g.error;
  const t = await byToken(request, env);
  if (!t) return json(404, { ok: false, error: "not_found" });
  const { message, error } = await readMessage(request);
  if (error) return error;
  const { status, error: refused } = await addMessage(env, t, "user", message, new Date(), null, t.token);
  if (refused) return refused;
  notifyReply(env, ctx, t, message);
  return json(200, { ok: true, status });
}

/** Tells support that the person replied. */
export const notifyReply = (env, ctx, t, message) =>
  mail(env, ctx, { kind: "ticket_user_reply", to: notifyTo(env), reply_to: t.email,
    subject: `Re: [Yoke ticket #${t.id}] ${t.subject}`, text: `${t.email} replied on ticket #${t.id}:\n\n${message}\n\nThread: ${ticketUrl(t.token)}\n` });

// Support's reply goes to the submitter by email, with the secret link to the ticket.
export const mailReply = (env, ctx, t, message) => ctx.waitUntil((async () => {
  const reply_to = await replyAddress(env, t.id);
  await sendMail(env, { kind: "ticket_admin_reply", to: t.email, subject: `Re: ${t.subject}`, ...(reply_to && { reply_to }),
    text: `${message}\n\n—\n${reply_to ? "Reply to this email, or see the ticket" : "See the ticket or reply"} here (keep this link private):\n${ticketUrl(t.token)}\n\nYoke\n${SITE}\n` });
})().catch((err) => console.error("ticket mail error", String(err))));

// A status change: resolved_at is set only while resolved, so retention counts from the last resolution.
// Any status but awaiting_support answers what the person wrote so far (handled_to), as a reply does.
// Putting the ticket back takes that back (handled_before), so a mistake doesn't cost them their place in
// the queue. Choosing the status it already has changes nothing. False when the ticket was deleted since the
// caller read it.
export async function setStatus(env, t, status) {
  const now = new Date().toISOString();
  await env.DB.batch([...dropDue(env, cutoff90(), t.id), env.DB.prepare(
    `UPDATE tickets SET status = ?1, updated_at = ?2, resolved_at = ?3,
       handled_before = CASE status WHEN 'awaiting_support' THEN handled_to ELSE handled_before END,
       handled_to = CASE ?1 WHEN 'awaiting_support' THEN handled_before
         ELSE (SELECT MAX(id) FROM ticket_messages WHERE ticket_id = ?4) END
     WHERE id = ?4 AND status <> ?1 AND status <> 'deleted'`,
  ).bind(status, now, status === "resolved" ? now : null, t.id)]);
  return Boolean(await ticketById(env, t.id));
}

// The bare row a deleted ticket leaves, to run in the batch that deletes it. where: a condition for leaving it.
const bareRow = (env, t, where = "1") =>
  env.DB.prepare(
    `INSERT INTO tickets (id, token, email, subject, status, ip_hash, created_at, updated_at)
     SELECT ?1, ?2, '', '', 'deleted', '', ?3, ?4 WHERE ${where}`,
  ).bind(t.id, `deleted-${t.id}`, t.created_at, new Date().toISOString());

// Deletes a ticket for good: its text, diagnostics, messages, sender and secret link. A bare row stays, so
// its number is never given out again and a reply meant for it can't reach someone else. That row is written
// anew, not emptied in place, which would leave most of a page (4 KB) taken for each.
async function eraseTicket(env, t) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ticket_messages WHERE ticket_id = ?1").bind(t.id),
    env.DB.prepare("DELETE FROM tickets WHERE id = ?1").bind(t.id),
    bareRow(env, t),
  ]);
}

export function isAdmin(request, env, secret = "ADMIN_TOKEN") {
  const want = env[secret];
  const header = request.headers.get("authorization") || "";
  if (!want || !header.startsWith("Bearer ")) return false;
  const got = header.slice("Bearer ".length);
  // Every character of the expected token is compared whatever the guess's length, so the time taken
  // says nothing about how long the token is or how much of it a guess got right.
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ (got.charCodeAt(i) || 0);
  return diff === 0;
}

async function handleAdmin(request, env, ctx, path) {
  if (!env.ADMIN_TOKEN) return json(503, { ok: false, error: "unavailable" });
  if (!isAdmin(request, env)) return json(401, { ok: false, error: "unauthorized" });
  if (path === "" && request.method === "GET") {
    // Pages in id order: `after` is the last id seen, and `next` is set while more may follow.
    const params = new URL(request.url).searchParams;
    const status = STATUSES.includes(params.get("status")) ? params.get("status") : null;
    const after = Math.max(0, Math.floor(Number(params.get("after")) || 0));
    const tickets = (await env.DB.prepare(
      "SELECT id, email, subject, status, source, type, created_at, updated_at FROM tickets " +
      `WHERE id > ?1 AND status <> 'deleted' ${status ? "AND status = ?3" : "AND ?3 IS NULL"} ORDER BY id LIMIT ?2`,
    ).bind(after, ADMIN_PAGE, status).all()).results;
    const next = tickets.length === ADMIN_PAGE ? tickets.at(-1).id : null;
    return json(200, { ok: true, tickets, next });
  }
  const m = /^\/(\d+)(\/messages)?$/.exec(path);
  const t = m && (await ticketById(env, Number(m[1])));
  if (!t) return notFound();
  if (!m[2] && request.method === "GET") {
    const { token, ip_hash, handled_to, handled_before, ...ticket } = t;
    return json(200, { ok: true, ticket: { ...ticket, url: ticketUrl(token), ...(await thread(env, t.id)) } });
  }
  if (!m[2] && request.method === "PATCH") {
    const { body, error } = await readJson(request);
    if (error) return json(error[0], { ok: false, error: error[1] });
    if (!STATUSES.includes(body.status)) return json(400, { ok: false, error: "invalid_status" });
    if (!(await setStatus(env, t, body.status))) return notFound();
    return json(200, { ok: true, status: body.status });
  }
  // This is also how to make room under the storage limit.
  if (!m[2] && request.method === "DELETE") {
    await eraseTicket(env, t);
    console.log(`ticket ${t.id} deleted`);
    return json(200, { ok: true });
  }
  if (m[2] && request.method === "POST") {
    const { message, error } = await readMessage(request);
    if (error) return error;
    const { status, token, error: refused } = await addMessage(env, t, "admin", message);
    if (refused) return refused;
    mailReply(env, ctx, { ...t, token }, message);
    return json(200, { ok: true, status });
  }
  return json(405, { ok: false, error: "method_not_allowed" });
}

export async function handleTickets(request, env, ctx, url) {
  const p = url.pathname;
  if (p === "/api/tickets") {
    return request.method === "POST" ? createTicket(request, env, ctx) : json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  }
  if (p === "/api/tickets/thread" || p === "/api/tickets/picture") return handleThread(request, env, ctx, p.endsWith("/picture"));
  if (p === "/api/admin/tickets" || p.startsWith("/api/admin/tickets/")) return handleAdmin(request, env, ctx, p.slice("/api/admin/tickets".length));
  return json(404, { ok: false, error: "not_found" });
}

// Runs the purge from the daily cron (src/worker.js), so retention holds through quiet periods. The claim
// keeps a retried or overlapping run from purging twice; its window is shorter than a day so a cron that
// fires a little earlier than yesterday's still runs.
const PURGE_GAP = 20 * 60 * 60 * 1000;
export async function maybePurge(env, now = Date.now()) {
  const claim = await env.DB.prepare("UPDATE ticket_purge SET ran_at = ?1 WHERE id = 1 AND ran_at < ?2")
    .bind(new Date(now).toISOString(), new Date(now - PURGE_GAP).toISOString()).run();
  if (claim.meta.changes !== 1) return null;
  const result = { ...(await purgeTickets(env, now)), messages: await purgeMessages(env, now) };
  console.log("ticket purge", JSON.stringify(result));
  return result;
}

// Retention: diagnostics and the picture go 90 days after resolution, the whole ticket 1 year after. When that takes the
// newest ticket, a bare row stays, since the next number is one more than the highest stored. Counted by the rows
// returned: D1's own count adds the rows that triggers changed.
export async function purgeTickets(env, now = Date.now()) {
  const y1 = new Date(now - 365 * DAY).toISOString();
  const newest = await env.DB.prepare("SELECT id, created_at FROM tickets ORDER BY id DESC LIMIT 1").first();
  if (!newest) return { cleared: 0, deleted: 0 };
  const [cleared, , , deleted] = await env.DB.batch([
    ...dropDue(env, cutoff90(now)),
    env.DB.prepare(`DELETE FROM ticket_messages WHERE ticket_id IN (${RESOLVED_BEFORE})`).bind(y1),
    env.DB.prepare("DELETE FROM tickets WHERE status = 'resolved' AND resolved_at < ?1 RETURNING id").bind(y1),
    bareRow(env, newest, "NOT EXISTS (SELECT 1 FROM tickets WHERE id >= ?1)"),
  ]);
  return { cleared: cleared.results.length, deleted: deleted.results.length };
}
