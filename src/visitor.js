// A visitor's id for one Pacific day, so PostHog can count unique visitors with nothing kept in the
// browser: a keyed hash of the address and browser name. The key is that day's random secret with
// IP_SALT, so once the day's secret is deleted the id can't be worked out from an address or
// matched to another day's id.

import { json } from "./worker.js";
import { laDate } from "./digest.js";
import { gate, sender } from "./tickets.js";

/** Marks an id made here: a page that got none sends a random id, which counts as no visitor. */
export const DAY_ID = "day-";

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

// Read for every id rather than held in the Worker's memory: an idle Worker can't clear what it holds, so a
// copy could outlast the day. The read is one row, by its key.
async function daySecret(env, day) {
  const read = () => env.DB.prepare("SELECT secret FROM visitor_days WHERE day = ?").bind(day).first();
  const row = await read();
  if (row) return row.secret;
  // Two first visitors of a day can both get here: one row wins, and both read it back.
  await env.DB.prepare("INSERT OR IGNORE INTO visitor_days (day, secret) VALUES (?, ?)")
    .bind(day, hex(crypto.getRandomValues(new Uint8Array(32)))).run();
  return (await read()).secret;
}

export async function visitorId(request, env, now = new Date()) {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip || !env.IP_SALT) return null;
  const secret = await daySecret(env, laDate(now));
  const bytes = (s) => new TextEncoder().encode(s);
  const key = await crypto.subtle.importKey("raw", bytes(`${env.IP_SALT}:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, bytes(`${sender(ip)}\n${request.headers.get("user-agent") ?? ""}`));
  return DAY_ID + hex(mac).slice(0, 32);
}

/** Milliseconds until the next Pacific midnight, which is 07:00 or 08:00 UTC with and without daylight time. */
export function msLeft(now) {
  const next = new Date(`${laDate(now)}T07:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (laDate(next) === laDate(now)) next.setUTCHours(8);
  return next - now;
}

/** GET /ph/visitor, asked by public/analytics.js before PostHog starts. */
export async function handleVisitor(request, env, now = new Date()) {
  const res = await answer(request, env, now);
  // For totals of requests, D1 reads (one for each 200) and errors: it says nothing of who asked.
  console.log({ route: "/ph/visitor", status: res.status });
  return res;
}

async function answer(request, env, now) {
  if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
  if (["dnt", "sec-gpc"].some((h) => request.headers.get(h) === "1")) return new Response(null, { status: 204 });
  try {
    if (!env.POSTHOG_RL) throw new Error("no POSTHOG_RL limiter");
    // The /ph proxy's 120 a minute for each address, counted apart. A page asks once and then sends the proxy
    // at least one request, so an office or a school behind one address meets the proxy's limit before this one.
    const { error } = await gate(request, env, "visitor:", "POSTHOG_RL");
    if (error) return error;
    const id = await visitorId(request, env, now);
    if (id) return json(200, { id, ms_left: msLeft(now) });
  } catch (err) {
    console.error("visitor id failed:", err?.message ?? err);
  }
  return json(503, { ok: false, error: "unavailable" });
}

/** Deletes the secrets of days that are over. */
export const forgetVisitorDays = (env, now = new Date()) =>
  env.DB.prepare("DELETE FROM visitor_days WHERE day < ?").bind(laDate(now)).run();
