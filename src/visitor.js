// GET /ph/visitor: the id public/analytics.js gives PostHog, so unique visitors can be counted with nothing
// stored in the browser. It is a keyed hash of the visitor's address (as the limits count it), browser and
// the Pacific date the daily email reports by, so it changes every day: someone who comes on two days counts
// on each, and two people on one network with the same browser count once.

import { laDate } from "./digest.js";
import { sender } from "./tickets.js";
import { json } from "./worker.js";

/** What every id starts with, so counts can leave out page loads that got none (PostHog makes one up then). */
export const DAY_ID = "day_";

/** Null without IP_SALT, when the hash could be undone by trying every address, or without an address. */
export async function visitorId(request, env, now = new Date()) {
  const ip = request.headers.get("cf-connecting-ip");
  if (!env.IP_SALT || !ip) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.IP_SALT), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const said = JSON.stringify(["visitor", laDate(now), sender(ip), request.headers.get("user-agent") ?? ""]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(said)));
  return DAY_ID + [...mac.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const handleVisitor = async (request, env) => json(200, { id: await visitorId(request, env) });
