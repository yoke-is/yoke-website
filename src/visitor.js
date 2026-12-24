// A visitor's id for one Pacific day, so PostHog can count unique visitors with nothing kept in the
// browser: a keyed hash of the address and browser name. The key is that day's random secret with
// IP_SALT, so once the day's secret is deleted the id can't be linked to an address or to another day's id.

import { json } from "./worker.js";
import { laDate } from "./digest.js";
import { sender } from "./tickets.js";

/** Marks an id made here: a page that got none sends a random id, which counts as no visitor. */
export const DAY_ID = "day-";

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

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

/** GET /ph/visitor, asked by public/analytics.js before PostHog starts. */
export async function handleVisitor(request, env, now) {
  if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
  if (request.headers.get("dnt") === "1") return new Response(null, { status: 204 });
  try {
    const id = await visitorId(request, env, now);
    if (id) return json(200, { id });
  } catch (err) {
    console.error("visitor id failed:", err?.message ?? err);
  }
  return json(503, { ok: false, error: "unavailable" });
}

/** Deletes the secrets of days that are over. */
export const forgetVisitorDays = (env, now = new Date()) =>
  env.DB.prepare("DELETE FROM visitor_days WHERE day < ?").bind(laDate(now)).run();
