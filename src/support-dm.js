// Messages between anyone signed in and one member of the customer success group (src/support.js,
// migrations/0016_cs_messages.sql), from any project in the app. The two people share no key, so the site
// keeps the words as sent and can read them; the app says so where the conversation opens.
//
//   GET    /api/support/messages?after=<id>       the caller's conversations with their messages after id
//   POST   /api/support/messages                  {to: <member handle>, message}: write to a member
//   POST   /api/support/messages/<id>             {message}: reply in a conversation the caller is in
//   POST   /api/support/messages/<id>/block       the member stops that account's messages
//   DELETE /api/support/messages/<id>/block       and takes that back
//   GET, DELETE /api/admin/messages               who takes the most room, and deleting one account's (tools/message-room.mjs)
//
// Limits per account, kept in the same statement as the write so requests at once can't pass them
// together: NEW_PER_DAY new conversations a day and SENT_PER_HOUR messages an hour (members' replies don't
// count). Two more are on what is stored, STORE: for one account's messages, and for everyone's together
// (migrations/0023_message_storage.sql). Members can always answer. Retention: a conversation with no message for a year goes, with its messages (purgeMessages).
// A member's blocks stay until they unblock or are removed, so after that year, while one stands, only the
// messages go: the conversation's own row (the writer's account id and name, and its dates) stays, since it
// is where the member finds the block and lifts it. Removing a member
// from the group deletes their conversations, the writers' messages included, and their blocks
// (migrations/0016_cs_messages.sql).

import { json, readBounded, sendMail } from "./worker.js";
import { accountLimit, signedIn } from "./identity.js";
import { memberFor } from "./support.js";
import { STORE as TICKETS, isAdmin } from "./tickets.js";

export const MESSAGE_MAX = 4000;
export const NEW_PER_DAY = 5;
export const SENT_PER_HOUR = 30;
export const PAGE = 500;
/** Past these many bytes stored, a person's message is refused: their own messages, and everyone's with members' answers. */
export const STORE = { account: 1024 * 1024, all: 50 * 1024 * 1024 };
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const NAME_MAX = 80;

const name = (signed) => {
  const n = typeof signed.name === "string" ? signed.name.replace(/\p{Cf}|(?!\s)\p{Cc}/gu, "").replace(/\s+/g, " ").trim() : "";
  return [...n].slice(0, NAME_MAX).join("") || "Someone using Yoke";
};

async function readMessage(request) {
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: json(415, { ok: false, error: "json_required" }) };
  }
  let body;
  try {
    const bytes = await readBounded(request, MESSAGE_MAX * 4 + 1024);
    if (!bytes) return { error: json(413, { ok: false, error: "too_large" }) };
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { error: json(400, { ok: false, error: "invalid_json" }) };
  }
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return { error: json(400, { ok: false, error: "message_required" }) };
  if ([...message].length > MESSAGE_MAX) return { error: json(413, { ok: false, error: "message_too_long" }) };
  return { body, message };
}

const blocked = async (env, member, signed) =>
  Boolean(await env.DB.prepare("SELECT 1 AS b FROM cs_blocks WHERE member = ?1 AND issuer = ?2 AND user_id = ?3")
    .bind(member, signed.issuer, signed.user).first());

// Every request to send, sent or not, counts on this for its account, members' replies too.
const sendLimit = (env, signed) => accountLimit(env, signed, "POSTHOG_RL", "messages:");

// What an account (?1, ?2) has stored: how many since ?3, and the bytes of all of them, counted as the
// migration counts them. STORE.account bounds how many there are to read. STORED is everyone's.
const SENT = "count(*) FILTER (WHERE m.created_at > ?3)";
const SIZE = "total(2304 + octet_length(m.body))";
const OWN = `FROM cs_messages m JOIN cs_conversations c ON c.id = m.conversation
     WHERE c.issuer = ?1 AND c.user_id = ?2 AND m.role = 'user'`;
const STORED = "(SELECT bytes FROM message_storage)";
// The limits on every message from a person, for the statement that writes it.
const FITS = `${STORED} < ${STORE.all} AND (SELECT ${SENT} < ${SENT_PER_HOUR} AND ${SIZE} < ${STORE.account} ${OWN})`;

// Refuses a blocked account in the statement that writes: `k` is the member's handle.
const NOT_BLOCKED = (k, issuer, user) => `NOT EXISTS (SELECT 1 FROM cs_blocks b WHERE b.member = ${k} AND b.issuer = ${issuer} AND b.user_id = ${user})`;

const tooMany = (seconds) => json(429, { ok: false, error: "rate_limited" }, { "retry-after": String(seconds) });

// The answer when the account can't send now, or start a conversation (fresh), else null. Asked before the
// profile is read; the write checks again, so requests at once can't pass together.
async function refusal(env, signed, now, fresh = false) {
  const { sent, size, stored, started } = await env.DB.prepare(
    `SELECT ${SENT} AS sent, ${SIZE} AS size, ${STORED} AS stored,
       (SELECT count(*) FROM cs_conversations WHERE issuer = ?1 AND user_id = ?2 AND created_at > ?4) AS started ${OWN}`,
  ).bind(signed.issuer, signed.user, new Date(now - HOUR).toISOString(), new Date(now - DAY).toISOString()).first();
  if (stored >= STORE.all) {
    console.error("message storage is full: refused a message (tools/message-room.mjs makes room)");
    return json(503, { ok: false, error: "messages_full", email: "hello@yoke.is" });
  }
  if (size >= STORE.account) return json(409, { ok: false, error: "account_messages_full", email: "hello@yoke.is" });
  return sent >= SENT_PER_HOUR || (fresh && started >= NEW_PER_DAY) ? tooMany(fresh ? 3600 : 600) : null;
}

// One message from the account that wrote first, under the limits. Returns its id, or null when one stood
// in the way, or since the caller looked the member blocked them or was removed.
async function addUserMessage(env, conversation, signed, message, now) {
  const at = now.toISOString();
  const added = await env.DB.prepare(
    `INSERT INTO cs_messages (conversation, role, body, created_at)
     SELECT t.id, 'user', ?5, ?6 FROM cs_conversations t
     WHERE t.id = ?4 AND ${NOT_BLOCKED("t.member", "?1", "?2")} AND ${FITS} RETURNING id`,
  ).bind(signed.issuer, signed.user, new Date(now - HOUR).toISOString(), conversation, message, at).first();
  if (!added) return null;
  await env.DB.prepare("UPDATE cs_conversations SET updated_at = ?2, name = ?3 WHERE id = ?1").bind(conversation, at, name(signed)).run();
  return added.id;
}

// A new conversation and its first message, in one transaction, under the limits: a message one of them
// refuses leaves no conversation to count against the day's.
async function firstMessage(env, member, signed, message, now) {
  const at = now.toISOString();
  const hour = new Date(now - HOUR).toISOString();
  const [, added] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO cs_conversations (issuer, user_id, member, name, created_at, updated_at)
       SELECT ?1, ?2, k.handle, ?5, ?6, ?6 FROM cs_members k WHERE k.handle = ?4 AND ${NOT_BLOCKED("k.handle", "?1", "?2")} AND ${FITS} AND
         (SELECT count(*) FROM cs_conversations WHERE issuer = ?1 AND user_id = ?2 AND created_at > ?7) < ${NEW_PER_DAY}
       ON CONFLICT (issuer, user_id, member) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
    ).bind(signed.issuer, signed.user, hour, member.handle, name(signed), at, new Date(now - DAY).toISOString()),
    env.DB.prepare(
      `INSERT INTO cs_messages (conversation, role, body, created_at)
       SELECT t.id, 'user', ?5, ?6 FROM cs_conversations t
       WHERE t.issuer = ?1 AND t.user_id = ?2 AND t.member = ?4 AND t.updated_at = ?6 AND ${NOT_BLOCKED("t.member", "?1", "?2")} AND ${FITS}
       RETURNING id, conversation`,
    ).bind(signed.issuer, signed.user, hour, member.handle, message, at),
  ]);
  const stored = added.results[0];
  if (!stored) return refusedWrite(env, member.handle, signed, "no_member", now, true);
  return json(200, { ok: true, conversation: stored.conversation, message: stored.id });
}

// Why a write stored nothing: the member is gone, or blocked the account, or a limit stood in the way.
async function refusedWrite(env, member, signed, gone, now, fresh = false) {
  if (!(await env.DB.prepare("SELECT 1 AS b FROM cs_members WHERE handle = ?1").bind(member).first())) return json(404, { ok: false, error: gone });
  if (await blocked(env, member, signed)) return json(403, { ok: false, error: "blocked" });
  return (await refusal(env, signed, now, fresh)) ?? tooMany(fresh ? 3600 : 600);
}

async function write(request, env) {
  const { signed, error } = await signedIn(request, env);
  if (error) return error;
  const over = await sendLimit(env, signed);
  if (over) return over;
  const { body, message, error: bad } = await readMessage(request);
  if (bad) return bad;
  const to = typeof body.to === "string" ? body.to : "";
  const member = /^cs_[0-9a-f]{16}$/.test(to) && (await env.DB.prepare("SELECT handle, name FROM cs_members WHERE handle = ?1").bind(to).first());
  if (!member) return json(404, { ok: false, error: "no_member" });
  const me = await memberFor(env, signed);
  if (me?.handle === member.handle) return json(400, { ok: false, error: "self" });
  if (await blocked(env, member.handle, signed)) return json(403, { ok: false, error: "blocked" });
  const now = new Date();
  const conv = await env.DB.prepare("SELECT id FROM cs_conversations WHERE issuer = ?1 AND user_id = ?2 AND member = ?3")
    .bind(signed.issuer, signed.user, member.handle).first();
  const no = await refusal(env, signed, now, !conv);
  if (no) return no;
  const { signed: person, error: refused } = await signedIn(request, env, { profile: true });
  if (refused) return refused;
  if (!conv) return firstMessage(env, member, person, message, now);
  const id = await addUserMessage(env, conv.id, person, message, now);
  if (id === null) return refusedWrite(env, member.handle, signed, "no_member", now);
  return json(200, { ok: true, conversation: conv.id, message: id });
}

// The conversation `id` and the caller's side in it ("user" or "member"), or null when they aren't in it.
async function side(env, id, signed) {
  const c = await env.DB.prepare("SELECT * FROM cs_conversations WHERE id = ?1").bind(id).first();
  if (!c) return null;
  if (c.issuer === signed.issuer && c.user_id === signed.user) return { c, role: "user" };
  const me = await memberFor(env, signed);
  return me?.handle === c.member ? { c, role: "member", me } : null;
}

async function reply(request, env, id) {
  const { signed, error } = await signedIn(request, env);
  if (error) return error;
  const over = await sendLimit(env, signed);
  if (over) return over;
  const s = await side(env, id, signed);
  if (!s) return json(404, { ok: false, error: "not_found" });
  const { message, error: bad } = await readMessage(request);
  if (bad) return bad;
  const now = new Date();
  if (s.role === "user") {
    if (await blocked(env, s.c.member, signed)) return json(403, { ok: false, error: "blocked" });
    const no = await refusal(env, signed, now);
    if (no) return no;
    const { signed: person, error: refused } = await signedIn(request, env, { profile: true });
    if (refused) return refused;
    const msg = await addUserMessage(env, s.c.id, person, message, now);
    if (msg === null) return refusedWrite(env, s.c.member, signed, "not_found", now);
    return json(200, { ok: true, conversation: s.c.id, message: msg });
  }
  // The person who wrote first may be in the group too, and have blocked this member in turn. Asked again
  // after the profile, since that takes a while.
  const shut = async () => {
    const writer = await memberFor(env, { issuer: s.c.issuer, user: s.c.user_id });
    return writer && (await blocked(env, writer.handle, signed)) ? json(403, { ok: false, error: "blocked" }) : null;
  };
  const no = await shut();
  if (no) return no;
  const { error: refused } = await signedIn(request, env, { profile: true });
  if (refused) return refused;
  const since = await shut();
  if (since) return since;
  const at = now.toISOString();
  const [added] = await env.DB.batch([
    env.DB.prepare("INSERT INTO cs_messages (conversation, role, body, created_at) SELECT id, 'member', ?2, ?3 FROM cs_conversations WHERE id = ?1 RETURNING id")
      .bind(s.c.id, message, at),
    env.DB.prepare("UPDATE cs_conversations SET updated_at = ?2 WHERE id = ?1").bind(s.c.id, at),
  ]);
  // Removing the member took the conversation with them.
  if (!added.results.length) return json(404, { ok: false, error: "not_found" });
  return json(200, { ok: true, conversation: s.c.id, message: added.results[0].id });
}

async function block(request, env, id, on) {
  const { signed, error } = await signedIn(request, env);
  if (error) return error;
  const s = await side(env, id, signed);
  if (!s) return json(404, { ok: false, error: "not_found" });
  if (s.role !== "member") return json(403, { ok: false, error: "members_only" });
  if (on) {
    // Only while the conversation is there: the purge may have just taken it, and a block without one can't be lifted.
    const kept = await env.DB.prepare(
      `INSERT INTO cs_blocks (member, issuer, user_id, created_at) SELECT member, issuer, user_id, ?2 FROM cs_conversations WHERE id = ?1
       ON CONFLICT (member, issuer, user_id) DO UPDATE SET created_at = created_at RETURNING member`,
    ).bind(id, new Date().toISOString()).first();
    if (!kept) return json(404, { ok: false, error: "not_found" });
  } else {
    await env.DB.prepare("DELETE FROM cs_blocks WHERE member = ?1 AND issuer = ?2 AND user_id = ?3")
      .bind(s.c.member, s.c.issuer, s.c.user_id).run();
  }
  return json(200, { ok: true, blocked: on });
}

// What the caller can read: each conversation they are in with its messages after `after`, oldest first,
// at most PAGE messages a call (`next` is the id to ask after for the rest). Reading from the start also
// gives a member the blocked conversations the purge emptied, so they can still unblock. The other person
// is named by their name only: a member by handle and name, an account never by its id or address.
async function list(request, env, url) {
  const { signed, error } = await signedIn(request, env);
  if (error) return error;
  const after = Math.max(0, Math.floor(Number(url.searchParams.get("after")) || 0));
  const me = await memberFor(env, signed);
  const rows = (await env.DB.prepare(
    `SELECT m.id, m.conversation, m.role, m.body, m.created_at,
            c.member, c.name, c.issuer, c.user_id, k.name AS member_name,
            EXISTS (SELECT 1 FROM cs_blocks b WHERE b.member = c.member AND b.issuer = c.issuer AND b.user_id = c.user_id) AS blocked
     FROM cs_messages m JOIN cs_conversations c ON c.id = m.conversation JOIN cs_members k ON k.handle = c.member
     WHERE m.id > ?1 AND ((c.issuer = ?2 AND c.user_id = ?3) OR c.member = ?4)
     ORDER BY m.id LIMIT ?5`,
  ).bind(after, signed.issuer, signed.user, me?.handle ?? "", PAGE).all()).results;
  const conversations = new Map();
  for (const r of rows) {
    const mine = r.issuer === signed.issuer && r.user_id === signed.user;
    const role = mine ? "user" : "member";
    let c = conversations.get(r.conversation);
    if (!c) {
      c = {
        id: r.conversation, as: role,
        with: mine ? { handle: r.member, name: r.member_name } : { name: r.name },
        ...(!mine && { blocked: Boolean(r.blocked) }),
        messages: [],
      };
      conversations.set(r.conversation, c);
    }
    c.messages.push({ id: r.id, from: r.role === role ? "me" : "them", body: r.body, created_at: r.created_at });
  }
  if (me && after === 0) {
    const emptied = (await env.DB.prepare(
      `SELECT c.id, c.name FROM cs_conversations c JOIN cs_blocks b ON b.member = c.member AND b.issuer = c.issuer AND b.user_id = c.user_id
       WHERE c.member = ?1 AND NOT EXISTS (SELECT 1 FROM cs_messages m WHERE m.conversation = c.id) ORDER BY c.id`,
    ).bind(me.handle).all()).results;
    for (const c of emptied) conversations.set(c.id, { id: c.id, as: "member", with: { name: c.name }, blocked: true, messages: [] });
  }
  return json(200, {
    ok: true, member: me?.handle ?? null,
    conversations: [...conversations.values()],
    last: rows.at(-1)?.id ?? after,
    next: rows.length === PAGE ? rows.at(-1).id : null,
  });
}

export async function handleMessages(request, env, url) {
  const rest = url.pathname.slice("/api/support/messages".length);
  if (rest === "") {
    if (request.method === "GET") return list(request, env, url);
    if (request.method === "POST") return write(request, env);
    return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET, POST" });
  }
  const m = /^\/(\d+)(\/block)?$/.exec(rest);
  if (!m) return json(404, { ok: false, error: "not_found" });
  const id = Number(m[1]);
  if (!m[2]) return request.method === "POST" ? reply(request, env, id) : json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  if (request.method === "POST") return block(request, env, id, true);
  if (request.method === "DELETE") return block(request, env, id, false);
  return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST, DELETE" });
}

/** From this share of a storage limit, whoever gets the support notices is mailed. */
const WARN_FROM = 0.8;

/**
 * Mails the support notices' address while `what` (message or ticket) takes most of its room, and again once
 * it is full, so someone can make room first. The 15-minute cron asks. Resend drops a repeat of the same mail
 * under the same key for a day, so each goes once a day (UTC), one that failed is tried again, and nothing is
 * kept here. For that the words must stay the same all day: no numbers from the count.
 */
async function warn(env, now, what, limit, words) {
  const { bytes } = await env.DB.prepare(`SELECT bytes FROM ${what}_storage`).first();
  if (bytes < WARN_FROM * limit) return null;
  const full = bytes >= limit;
  return sendMail(env, {
    kind: `${what}_storage`, to: env.SUPPORT_NOTIFY || "hello@yoke.is", subject: `Support ${what}s: storage is ${full ? "full" : "over 80% full"}`, text: words(full),
    idempotencyKey: `${what}-storage-${full ? "full" : "high"}-${now.toISOString().slice(0, 10)}`, signal: AbortSignal.timeout(10000),
  });
}

export const warnStorage = (env, now = new Date()) => warn(env, now, "message", STORE.all, (full) => `${full
    ? "Messages to the support group have filled their room in the site's database. New ones from people are refused until some is freed; members can still answer."
    : "Messages to the support group take more than 80% of their room in the site's database. Once it is full, new ones from people are refused."}

To see which accounts take the most, and to make room (needs ADMIN_TOKEN):
  node tools/message-room.mjs list
  node tools/message-room.mjs remove USER... --yes

remove deletes the conversations an account started, for good. To stop an account from writing again, ban it in Clerk first.

This comes once a day until there is room.
`);

export const warnTicketStorage = (env, now = new Date()) => warn(env, now, "ticket", TICKETS.all, (full) => `${full
    ? "Support tickets have filled their room in the site's database. New tickets and replies from people are refused until some is freed; support can still answer. Even once there is room, new tickets are"
    : "Support tickets take more than 80% of their room in the site's database. Once it is full, new ones and replies from people are refused. Already, new tickets are"} kept without their diagnostics, until all tickets together take less than ${TICKETS.diagnostics / (1024 * 1024)} MB.

To list tickets, oldest first and 200 at a time (add ?after=NUMBER for those after one), and to delete one (both need ADMIN_TOKEN):
  curl -H "authorization: Bearer $ADMIN_TOKEN" "https://yoke.is/api/admin/tickets"
  curl -X DELETE -H "authorization: Bearer $ADMIN_TOKEN" "https://yoke.is/api/admin/tickets/NUMBER"

Deleting a ticket takes its messages and diagnostics with it, for good.

This comes once a day until there is room.
`);

/** The most accounts one admin list answers, the most stored first. */
export const ACCOUNTS_MAX = 50;

// /api/admin/messages: GET lists the accounts whose conversations take the most, members' answers included,
// never what anyone wrote. DELETE {issuer, user} deletes the conversations one account started, answers
// included, for good, and says what went. As in the purge, a conversation whose writer is blocked keeps its record, so the member can
// still unblock them. The account can write again after.
export async function handleAdminMessages(request, env) {
  if (!env.ADMIN_TOKEN) return json(503, { ok: false, error: "unavailable" });
  if (!isAdmin(request, env)) return json(401, { ok: false, error: "unauthorized" });
  if (request.method === "GET") {
    // `name` is the one on the conversation with the newest message, the row max() picks.
    const [accounts, stored] = await env.DB.batch([
      env.DB.prepare(
        `SELECT c.issuer, c.user_id AS user, c.name, count(DISTINCT c.id) AS conversations, count(*) FILTER (WHERE m.role = 'user') AS messages,
           count(*) FILTER (WHERE m.role = 'member') AS answers, ${SIZE} AS bytes, max(m.created_at) AS newest
         FROM cs_messages m JOIN cs_conversations c ON c.id = m.conversation
         GROUP BY c.issuer, c.user_id ORDER BY bytes DESC, c.issuer, c.user_id LIMIT ?1`,
      ).bind(ACCOUNTS_MAX + 1),
      env.DB.prepare(`SELECT ${STORED} AS bytes`),
    ]);
    return json(200, {
      ok: true, bytes: stored.results[0].bytes, limit: STORE.all,
      accounts: accounts.results.slice(0, ACCOUNTS_MAX), more: accounts.results.length > ACCOUNTS_MAX,
    });
  }
  if (request.method !== "DELETE") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET, DELETE" });
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, error: "invalid_json" });
  }
  const { issuer, user } = body ?? {};
  if (typeof issuer !== "string" || typeof user !== "string" || !issuer || !user) return json(400, { ok: false, error: "invalid_account" });
  // One transaction, so what it says went is what went.
  const [had, , gone] = await env.DB.batch([
    env.DB.prepare(
      `SELECT count(DISTINCT c.id) AS conversations, count(m.id) AS messages, ${SIZE} AS bytes
       FROM cs_conversations c LEFT JOIN cs_messages m ON m.conversation = c.id WHERE c.issuer = ?1 AND c.user_id = ?2`,
    ).bind(issuer, user),
    env.DB.prepare("DELETE FROM cs_messages WHERE conversation IN (SELECT id FROM cs_conversations WHERE issuer = ?1 AND user_id = ?2)").bind(issuer, user),
    env.DB.prepare(`DELETE FROM cs_conversations WHERE issuer = ?1 AND user_id = ?2 AND ${WRITER_NOT_BLOCKED} RETURNING id`).bind(issuer, user),
  ]);
  const { conversations, messages, bytes } = had.results[0];
  if (!conversations) return json(404, { ok: false, error: "not_found" });
  return json(200, { ok: true, messages, bytes, conversations: gone.results.length, kept: conversations - gone.results.length });
}

// For a DELETE of cs_conversations: only those whose writer the member hasn't blocked.
const WRITER_NOT_BLOCKED = NOT_BLOCKED("cs_conversations.member", "cs_conversations.issuer", "cs_conversations.user_id");

// Retention: a conversation with no message for a year goes, with its messages. While its writer is
// blocked only the messages go.
export async function purgeMessages(env, now = Date.now()) {
  const y1 = new Date(now - 365 * DAY).toISOString();
  const [, deleted] = await env.DB.batch([
    env.DB.prepare("DELETE FROM cs_messages WHERE conversation IN (SELECT id FROM cs_conversations WHERE updated_at < ?1)").bind(y1),
    env.DB.prepare(`DELETE FROM cs_conversations WHERE updated_at < ?1 AND ${WRITER_NOT_BLOCKED}`).bind(y1),
  ]);
  return { conversations: deleted.meta.changes };
}
