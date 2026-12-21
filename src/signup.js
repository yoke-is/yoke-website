import { json, normalizeEmail, sha256Hex } from "./worker.js";
import { requestConfirmation } from "./changelog-mail.js";

const CSP = "default-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";
function answer(isForm, status, message) {
  if (!isForm) return json(status, { ok: status === 200, message });
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign up · Yoke</title><link rel="stylesheet" href="/styles.css"><main class="wrap band"><h1>${status === 200 ? "Thanks" : "Not saved"}</h1><p role="status">${message}</p><p><a href="/signup">Back to sign-up</a> · <a href="/">Yoke home</a></p></main></html>`, {
    status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": CSP, "x-content-type-options": "nosniff" },
  });
}

export async function handleSignup(request, env, ctx) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const isForm = type === "application/x-www-form-urlencoded";
  const fail = (status, message) => answer(isForm, status, message);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail(403, "Sign up from the form on yoke.is.");
  if (!env.IP_SALT) return fail(503, "Sign-up is unavailable. Please try again later.");
  if (Number(request.headers.get("content-length")) > 2048) return fail(413, "That submission was too large.");
  let text = "";
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return fail(413, "That submission was too large."); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  let body;
  try { body = isForm ? Object.fromEntries(new URLSearchParams(text)) : type === "application/json" ? JSON.parse(text) : null; }
  catch { return fail(400, "Enter a complete email address."); }
  const email = normalizeEmail(body?.email);
  const updates = isForm ? body?.updates === "on" : body?.updates === true;
  if (!email || (!isForm && body?.updates !== undefined && typeof body.updates !== "boolean")) return fail(400, "Enter a complete email address and a valid email preference.");
  if (updates && !env.RESEND_API_KEY) return fail(503, "Email updates are unavailable. Please try again later.");
  const ipHash = await sha256Hex(`${env.IP_SALT}:${request.headers.get("cf-connecting-ip") || "unknown"}`);
  if (env.WAITLIST_RL && !(await env.WAITLIST_RL.limit({ key: `signup:${ipHash}` })).success) return fail(429, "Too many attempts. Wait a minute and try again.");
  try {
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO signups (email, initial_updates, created_at, updated_at, ip_hash) VALUES (?1, ?2, ?3, ?3, ?4) " +
      "ON CONFLICT(email) DO NOTHING")
      .bind(email, updates ? 1 : 0, now, ipHash).run();
    if (updates) await requestConfirmation(env, ctx, email, ipHash);
  } catch (err) {
    console.error("sign-up failed", err?.message);
    return fail(503, "We couldn’t save your complete sign-up. Please try again.");
  }
  return answer(isForm, 200, updates
    ? "Sign-up saved. Check your inbox for a link to confirm release emails. Nothing else is sent until you confirm."
    : "Sign-up saved without a new email subscription. To stop existing updates, use the unsubscribe link in your email.");
}
