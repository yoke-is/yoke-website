// Yoke Analytics: how people find, install and use Yoke, for a project's members. Yoke's hosting lets in
// only people who may open the page, before any of this runs, so the page has to stay Private there.
//
// This Worker holds the key to PostHog. It runs its own fixed queries (numbers.js) and sends the browser
// finished totals: no key, no query and no script.

import { RANGES, readTotals } from "./numbers.js";
import { page, STYLE } from "./page.js";

const HEADERS = {
  "cache-control": "private, no-store",
  "content-security-policy": "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex",
};
const answer = (status, type, body, more) =>
  new Response(body, { status, headers: { ...HEADERS, "content-type": `${type}; charset=utf-8`, ...more } });

/** Totals already read, by range, so reloading doesn't ask PostHog again. */
const KEEP_MS = 5 * 60_000;
const kept = new Map();

async function totals(env, days, now) {
  const last = kept.get(days);
  if (last && now - last.at < KEEP_MS) return last.totals;
  const fresh = await readTotals(env, days, now);
  // A part that failed is asked for again on the next load.
  if (fresh.parts_ok) kept.set(days, { at: now, totals: fresh });
  return fresh;
}

export async function handle(request, env, now = Date.now()) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return answer(405, "text/plain", "Method not allowed", { allow: "GET, HEAD" });
  }
  const url = new URL(request.url);
  const send = (type, body) => answer(200, type, request.method === "HEAD" ? null : body);
  if (url.pathname === "/style.css") return send("text/css", STYLE);
  if (url.pathname !== "/" && url.pathname !== "/totals.json") return answer(404, "text/plain", "Not found");
  const days = RANGES.find((n) => String(n) === url.searchParams.get("days")) ?? 30;
  const ready = !!(env.POSTHOG_READ_KEY && env.POSTHOG_PROJECT_ID);
  if (url.pathname === "/totals.json") {
    if (!ready) return answer(503, "application/json", JSON.stringify({ error: "no_key" }));
    return send("application/json", JSON.stringify(await totals(env, days, now)));
  }
  return send("text/html", page(ready ? await totals(env, days, now) : null, days));
}

export default { fetch: (request, env) => handle(request, env) };
