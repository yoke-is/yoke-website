// Replies by email to a support ticket: a reply to one of its emails is added to the ticket as the person's.
//
// Off unless TICKET_REPLY_ENABLED is "true", TICKET_REPLY_TO names the address replies go to and the secret
// TICKET_REPLY_KEY is set (wrangler.toml). Each ticket has an address of its own under it,
// reply+<number>.<code>@…, whose code only this Worker can make. The code alone lets nobody write: the email
// must also come from the ticket's address, proven by its domain (provenFrom in src/read-email.js).

import { LIMITS, addMessage, notifyReply, ticketById } from "./tickets.js";
import { automatic, fromAddress, provenFrom, readEmail, typedWords } from "./read-email.js";

/** The largest email read, attachments included. */
export const EMAIL_MAX = 10 * 1024 * 1024;

/** How long after a reply was added the same words are taken for that email delivered again. */
export const REPEAT_MS = 6 * 3600e3;

const encode = (s) => new TextEncoder().encode(s);
const hmacKey = (env, use) => crypto.subtle.importKey("raw", encode(env.TICKET_REPLY_KEY), { name: "HMAC", hash: "SHA-256" }, false, [use]);
const signed = (id) => encode(`ticket-reply-v1:${id}`);

export const repliesOn = (env) => env.TICKET_REPLY_ENABLED === "true" && Boolean(env.TICKET_REPLY_KEY) && /^[^@+\s]+@[^@\s]+$/.test(env.TICKET_REPLY_TO ?? "");

/** The address that takes replies to ticket `id`, or null while replies by email are off. */
export async function replyAddress(env, id) {
  if (!repliesOn(env)) return null;
  const code = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env, "sign"), signed(id)));
  const [local, domain] = env.TICKET_REPLY_TO.split("@");
  return `${local}+${id}.${[...code].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40)}@${domain}`;
}

/** The ticket number an address was made for, or null when it wasn't made here. */
async function ticketAt(env, to) {
  const id = Number(to.match(/\+([1-9]\d{0,14})\.[0-9a-f]{40}@/i)?.[1]);
  if (!id) return null;
  const digest = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", encode(s.toLowerCase())));
  const [want, got] = await Promise.all([digest(await replyAddress(env, id)), digest(to)]);
  return want.reduce((diff, b, i) => diff | (b ^ got[i]), 0) === 0 ? id : null;
}

// One answer for a wrong address, a wrong sender and an unproven one, so it tells a stranger nothing.
const NOT_YOURS = "Yoke couldn't match this reply to a ticket. Reply from the address the ticket's emails go to, or use the link in them.";
const TRY_LINK = "Please reply with the link in the ticket's email.";

/** The Worker's email handler. An email it doesn't take is refused with a reason, which the person's own mail
 *  service tells them; one a machine sent is dropped. When saving fails the error goes on to Cloudflare, which
 *  has the sending server try again later. */
export async function handleTicketEmail(message, env, ctx) {
  if (!repliesOn(env)) return message.setReject("Yoke doesn't take replies at this address.");
  if (message.rawSize > EMAIL_MAX) return message.setReject(`That email is too large. ${TRY_LINK}`);
  const id = await ticketAt(env, message.to);
  if (!id) return message.setReject(NOT_YOURS);
  const { headers, text, files } = readEmail(new Uint8Array(await new Response(message.raw).arrayBuffer()));
  if (!message.from || automatic(headers)) return console.log("ticket email: dropped an automatic one");
  const from = fromAddress(headers);
  if (!from || !provenFrom(headers, from.split("@")[1])) return message.setReject(NOT_YOURS);
  const refused = await take(env, ctx, id, from, text, files);
  if (refused) message.setReject(refused);
}

/** Adds the email to ticket `id`, or answers why not. */
async function take(env, ctx, id, from, text, files) {
  const t = await ticketById(env, id);
  if (!t || t.email.toLowerCase() !== from) return NOT_YOURS;
  if (env.TICKETS_RL && !(await env.TICKETS_RL.limit({ key: `email:${id}` })).success) return `That was too many replies in a minute. ${TRY_LINK}`;
  const words = text && typedWords(text);
  if (!words) return `Yoke found no plain text of yours in that email. ${TRY_LINK}`;
  const body = files ? `${words}\n\n[Sent by email with ${files === 1 ? "a file" : `${files} files`}, which Yoke didn't keep.]` : words;
  if (body.length > LIMITS.message) return `That reply is too long. ${TRY_LINK}`;
  // A mail server that didn't hear the first delivery was taken sends the same email again. The same words
  // later, or once support has moved the ticket on, are a new reply.
  const last = await env.DB.prepare("SELECT role, body, created_at FROM ticket_messages WHERE ticket_id = ?1 ORDER BY id DESC LIMIT 1").bind(id).first();
  if (t.status === "awaiting_support" && last?.role === "user" && last.body === body && Date.now() - Date.parse(last.created_at) < REPEAT_MS) return null;
  const { token, error } = await addMessage(env, t, "user", body);
  if (error) return `Yoke couldn't add your reply to the ticket. Please write to hello@yoke.is.`;
  notifyReply(env, ctx, { ...t, token }, body);
  return null;
}
