// Support tickets: /api/tickets (public, rate-limited), /api/admin/tickets (bearer ADMIN_TOKEN), and the
// daily retention purge.

import { json, normalizeEmail, sha256Hex, sendMail } from "./worker.js";
import { accountLimit, hasBearer, signedIn } from "./identity.js";
import { purgeMessages } from "./support-dm.js";

export const LIMITS = { body: 80 * 1024, subject: 200, message: 8000, diagnostics: 64 * 1024, short: 100 };
export const ACKS_PER_DAY = 3;
export const LINKS_PER_DAY = 3;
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
  const text = new TextDecoder().decode(bytes);
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" ? { body } : { error: [400, "invalid_json"] };
  } catch {
    return { error: [400, "invalid_json"] };
  }
}

// The address a limit counts by. One IPv6 customer usually has a whole /64 to pick addresses from, so those
// count as one; IPv4, also when written as IPv6 (::ffff:1.2.3.4), counts by the address.
function sender(ip) {
  ip = ip.replace(/^::ffff:(?=\d+\.)/i, "");
  if (!ip.includes(":")) return ip;
  const [left, right] = ip.split("::").map((part) => (part ? part.split(":") : []));
  const zeros = right ? Array(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  return `${[...left, ...zeros, ...(right ?? [])].slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

// Shared gate for the public POSTs: same-origin browsers only, salted hash of the sender's address (an IPv6
// one's /64), then the rate limit, counted apart for each `scope`.
export async function gate(request, env, scope = "") {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return { error: json(403, { ok: false, error: "forbidden" }) };
  if (!env.IP_SALT) return { error: json(503, { ok: false, error: "unavailable" }) };
  const ipHash = await sha256Hex(`${env.IP_SALT}:${sender(request.headers.get("cf-connecting-ip") || "unknown")}`);
  if (env.TICKETS_RL) {
    const { success } = await env.TICKETS_RL.limit({ key: scope + ipHash });
    if (!success) return { error: json(429, { ok: false, error: "rate_limited" }, { "retry-after": "60" }) };
  }
  return { ipHash, ipKnown: Boolean(request.headers.get("cf-connecting-ip")) };
}

export const mail = (env, ctx, msg) =>
  ctx.waitUntil(sendMail(env, msg).catch((err) => console.error("ticket mail error", String(err))));

const notifyTo = (env) => env.SUPPORT_NOTIFY || "hello@yoke.is";

async function createTicket(request, env, ctx) {
  const g = await gate(request, env);
  if (g.error) return g.error;
  const { body, error } = await readJson(request);
  if (error) return json(error[0], { ok: false, error: error[1] });
  // Honeypot: the form hides this field from people, so a filled one is a bot. Pretend success.
  if (body.website) return json(200, { ok: true });

  // Signed in, the ticket belongs to that account and its replies go to the account's verified address
  // (its primary one, else another it verified), whatever address was typed; an account with no verified
  // address gets them at the typed one. A sign-in that fails is refused rather than taken as signed out,
  // so the app never makes a ticket it then can't list.
  let account = null;
  if (hasBearer(request)) {
    const { signed, error: signedOut } = await signedIn(request, env);
    if (signedOut) return signedOut;
    const over = await accountLimit(env, signed, "TICKETS_RL", "account:");
    if (over) return over;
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

  const now = new Date();
  const token = newToken();
  let id;
  try {
    // One batch is one transaction: the ticket never exists without its first message.
    const [created] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO tickets (token, email, subject, source, app_version, os, diagnostics, ip_hash, created_at, updated_at, user_id, issuer)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11) RETURNING id`,
      ).bind(token, email, subject, body.source === "app" ? "app" : "web", str(body.app_version, LIMITS.short),
        str(body.os, LIMITS.short), diagnostics, g.ipHash, now.toISOString(), account?.user ?? null, account?.issuer ?? null),
      env.DB.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) SELECT id, 'user', ?2, ?3 FROM tickets WHERE token = ?1")
        .bind(token, message, now.toISOString()),
    ]);
    id = created.results[0].id;
  } catch (err) {
    console.error("ticket insert failed", String(err));
    return json(503, { ok: false, error: "unavailable" });
  }

  const url = ticketUrl(token);
  mail(env, ctx, {
    kind: "ticket_new", to: notifyTo(env), reply_to: email, subject: `[Yoke ticket #${id}] ${subject}`,
    text: `New ticket #${id} from ${email} (${body.source === "app" ? "app" : "web"}` +
      `${body.app_version ? `, ${str(body.app_version, LIMITS.short)}` : ""}${body.os ? `, ${str(body.os, LIMITS.short)}` : ""}).\n\n` +
      `${message}\n\n${diagnostics ? `Diagnostics attached (${diagnostics.length} chars).\n` : ""}Thread: ${url}\n`,
  });
  // Confirmations go only to the submitter, at most ACKS_PER_DAY per address and per sender (IP hash) a day,
  // so the form can't be used to flood someone's inbox, even with a different +tag on each address.
  // Without a client IP (never on Cloudflare's edge) every sender would share one hash, so only the
  // per-address cap applies.
  // The count and the claim are one statement, so concurrent submissions can't all pass the check.
  const since = new Date(now - DAY).toISOString();
  const confirmation = Boolean(env.RESEND_API_KEY) && (await env.DB.prepare(
    `UPDATE tickets SET acked = 1 WHERE id = ?1 AND
       (SELECT count(*) FROM tickets WHERE email = ?2 AND acked = 1 AND created_at > ?3) < ?4 AND
       (?6 = 0 OR (SELECT count(*) FROM tickets WHERE ip_hash = ?5 AND acked = 1 AND created_at > ?3) < ?4)`,
  ).bind(id, email, since, ACKS_PER_DAY, g.ipHash, g.ipKnown ? 1 : 0).run()).meta.changes === 1;
  if (confirmation) {
    mail(env, ctx, {
      kind: "ticket_ack", to: email, subject: "We've got your ticket",
      text: `Hi,\n\nThanks for writing in. We've got your ticket and a person will read it.\n\n` +
        `See it and reply here (keep this link private; anyone with it can read the ticket):\n${url}\n\n` +
        `If you didn't send this, ignore this email.\n\nYoke\n${SITE}\n`,
    });
  }
  return json(200, { ok: true, number: id, url, token, confirmation });
}

const thread = async (env, id) =>
  (await env.DB.prepare("SELECT role, body, created_at FROM ticket_messages WHERE ticket_id = ?1 ORDER BY id")
    .bind(id).all()).results;

async function byToken(request, env) {
  const token = request.headers.get("x-ticket-token") || "";
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  return env.DB.prepare("SELECT * FROM tickets WHERE token = ?1").bind(token).first();
}

// author: the customer success member's handle, for a reply sent from yoke.is/admin (src/support-queue.js).
export async function addMessage(env, ticket, role, body, now = new Date(), author = null) {
  const status = role === "admin" ? "awaiting_user" : "awaiting_support";
  await env.DB.batch([
    env.DB.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at, author) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(ticket.id, role, body, now.toISOString(), author),
    env.DB.prepare("UPDATE tickets SET status = ?1, updated_at = ?2, resolved_at = NULL WHERE id = ?3")
      .bind(status, now.toISOString(), ticket.id),
  ]);
  return status;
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
async function handleThread(request, env, ctx) {
  if (request.method === "GET") {
    const t = await byToken(request, env);
    if (!t) return json(404, { ok: false, error: "not_found" });
    return json(200, { ok: true, ticket: { id: t.id, subject: t.subject, status: t.status, created_at: t.created_at,
      messages: await thread(env, t.id) } });
  }
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET, POST" });
  const g = await gate(request, env);
  if (g.error) return g.error;
  const t = await byToken(request, env);
  if (!t) return json(404, { ok: false, error: "not_found" });
  const { message, error } = await readMessage(request);
  if (error) return error;
  const status = await addMessage(env, t, "user", message);
  mail(env, ctx, { kind: "ticket_user_reply", to: notifyTo(env), reply_to: t.email,
    subject: `Re: [Yoke ticket #${t.id}] ${t.subject}`, text: `${t.email} replied on ticket #${t.id}:\n\n${message}\n\nThread: ${ticketUrl(t.token)}\n` });
  return json(200, { ok: true, status });
}

const MAIL_WAIT = 10_000;

// Replaces a ticket's secret link: the old one stops working and the new one goes by email to the ticket's
// address, never in the answer. Whoever else holds the old link can ask for this too, so answering with the
// new one could hand them the ticket and shut its owner out.
async function replaceLink(request, env) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  const g = await gate(request, env);
  if (g.error) return g.error;
  if (!env.RESEND_API_KEY) return json(503, { ok: false, error: "unavailable" });
  const t = await byToken(request, env);
  if (!t) return json(404, { ok: false, error: "not_found" });

  // Anyone can open tickets with someone else's address, so the mail has the confirmations' caps: other
  // tickets with this address, or from this ticket's sender, whose link was replaced in the last day. This
  // ticket isn't counted: only its address gets each new link. The caps and the change are one statement, so
  // of two requests at once only one replaces the link.
  const now = new Date();
  const token = newToken();
  const others = "SELECT count(*) FROM tickets WHERE id <> ?1 AND link_replaced_at > ?5 AND";
  const { meta } = await env.DB.prepare(
    `UPDATE tickets SET token = ?3, link_replaced_at = ?4 WHERE id = ?1 AND token = ?2 AND
       (${others} email = ?6) < ?9 AND (?8 = 0 OR (${others} ip_hash = ?7) < ?9)`,
  ).bind(t.id, t.token, token, now.toISOString(), new Date(now - DAY).toISOString(), t.email, t.ip_hash, g.ipKnown ? 1 : 0, LINKS_PER_DAY).run();
  if (meta.changes !== 1) {
    return (await byToken(request, env)) ? json(429, { ok: false, error: "too_many_links" }) : json(404, { ok: false, error: "not_found" });
  }

  const sent = await sendMail(env, {
    kind: "ticket_link", to: t.email, subject: "Your ticket has a new link", signal: AbortSignal.timeout(MAIL_WAIT),
    text: `Hi,\n\nThe private link to your ticket #${t.id} was replaced, and the old one no longer works.\n\n` +
      `See your ticket and reply here (keep this link private; anyone with it can read the ticket):\n${ticketUrl(token)}\n\n` +
      `If you didn't ask for this, someone else who had the old link did. This email is the only place we sent the new one.\n\nYoke\n${SITE}\n`,
  }).catch((err) => (console.error("ticket mail error", String(err)), {}));
  if (sent.status >= 200 && sent.status < 300) return json(200, { ok: true });
  // Without the email nobody has the new link, so the old one works again.
  await env.DB.prepare("UPDATE tickets SET token = ?1, link_replaced_at = ?2 WHERE id = ?3 AND token = ?4")
    .bind(t.token, t.link_replaced_at, t.id, token).run();
  return json(503, { ok: false, error: "mail_failed" });
}

// Support's reply goes to the submitter by email, with the secret link to the whole ticket.
export const mailReply = (env, ctx, t, message) =>
  mail(env, ctx, { kind: "ticket_admin_reply", to: t.email, subject: `Re: ${t.subject}`,
    text: `${message}\n\n—\nReply or see the whole ticket here (keep this link private):\n${ticketUrl(t.token)}\n\nYoke\n${SITE}\n` });

// A status change: resolved_at is set only while resolved, so retention counts from the last resolution.
// Any status but awaiting_support answers what the person wrote so far (handled_to), as a reply does.
// Putting the ticket back takes that back (handled_before), so a mistake doesn't cost them their place in
// the queue. Choosing the status it already has changes nothing.
export async function setStatus(env, t, status) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE tickets SET status = ?1, updated_at = ?2, resolved_at = ?3,
       handled_before = CASE status WHEN 'awaiting_support' THEN handled_to ELSE handled_before END,
       handled_to = CASE ?1 WHEN 'awaiting_support' THEN handled_before
         ELSE (SELECT MAX(id) FROM ticket_messages WHERE ticket_id = ?4) END
     WHERE id = ?4 AND status <> ?1`,
  ).bind(status, now, status === "resolved" ? now : null, t.id).run();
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
      "SELECT id, email, subject, status, source, created_at, updated_at FROM tickets " +
      `WHERE id > ?1 ${status ? "AND status = ?3" : "AND ?3 IS NULL"} ORDER BY id LIMIT ?2`,
    ).bind(after, ADMIN_PAGE, status).all()).results;
    const next = tickets.length === ADMIN_PAGE ? tickets.at(-1).id : null;
    return json(200, { ok: true, tickets, next });
  }
  const m = /^\/(\d+)(\/messages)?$/.exec(path);
  const t = m && (await env.DB.prepare("SELECT * FROM tickets WHERE id = ?1").bind(Number(m[1])).first());
  if (!t) return json(404, { ok: false, error: "not_found" });
  if (!m[2] && request.method === "GET") {
    const { token, ip_hash, handled_to, handled_before, ...ticket } = t;
    return json(200, { ok: true, ticket: { ...ticket, url: ticketUrl(token), messages: await thread(env, t.id) } });
  }
  if (!m[2] && request.method === "PATCH") {
    const { body, error } = await readJson(request);
    if (error) return json(error[0], { ok: false, error: error[1] });
    if (!STATUSES.includes(body.status)) return json(400, { ok: false, error: "invalid_status" });
    await setStatus(env, t, body.status);
    return json(200, { ok: true, status: body.status });
  }
  if (m[2] && request.method === "POST") {
    const { message, error } = await readMessage(request);
    if (error) return error;
    const status = await addMessage(env, t, "admin", message);
    mailReply(env, ctx, t, message);
    return json(200, { ok: true, status });
  }
  return json(405, { ok: false, error: "method_not_allowed" });
}

export async function handleTickets(request, env, ctx, url) {
  const p = url.pathname;
  if (p === "/api/tickets") {
    return request.method === "POST" ? createTicket(request, env, ctx) : json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  }
  if (p === "/api/tickets/thread") return handleThread(request, env, ctx);
  if (p === "/api/tickets/link") return replaceLink(request, env);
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

// Retention: diagnostics go 90 days after resolution, the whole ticket 1 year after.
export async function purgeTickets(env, now = Date.now()) {
  const d90 = new Date(now - 90 * DAY).toISOString();
  const y1 = new Date(now - 365 * DAY).toISOString();
  const old = "SELECT id FROM tickets WHERE status = 'resolved' AND resolved_at < ?1";
  const [cleared, , deleted] = await env.DB.batch([
    env.DB.prepare("UPDATE tickets SET diagnostics = NULL WHERE status = 'resolved' AND resolved_at < ?1 AND diagnostics IS NOT NULL").bind(d90),
    env.DB.prepare(`DELETE FROM ticket_messages WHERE ticket_id IN (${old})`).bind(y1),
    env.DB.prepare("DELETE FROM tickets WHERE status = 'resolved' AND resolved_at < ?1").bind(y1),
  ]);
  return { cleared: cleared.meta.changes, deleted: deleted.meta.changes };
}
