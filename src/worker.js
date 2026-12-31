// yoke.is Worker: static assets from ./public, plus POST /api/waitlist (D1 + Resend confirmation).
// /blog is built in src/blog.js, /changelog in src/changelog.js,
// and its email subscriptions are in src/changelog-mail.js;
// support tickets are in src/tickets.js, the customer success group in src/support.js and its queue (yoke.is/admin) in src/support-queue.js; secret links to app logs in src/logs.js; the daily stats email (cron and /api/admin/digest) in src/digest.js.

import { handleChangelog, handleChangelogApi, handleHandled } from "./changelog.js";
import { handleContributors } from "./changelog-credits.js";
import { handleContributorsPage } from "./contributors.js";
import { handleSubscribe, handleSubscription } from "./changelog-mail.js";
import { postNewToX } from "./changelog-x.js";
import { postNewToLinkedIn } from "./changelog-linkedin.js";
import { handleTickets, isAdmin, maybePurge, senderHash } from "./tickets.js";
import { handleTicketEmail } from "./ticket-email.js";
import { DIGEST_CRON, handleDigest, sendDigest } from "./digest.js";
import { handleSignup } from "./signup.js";
import { sendReleases } from "./release-mail.js";
import { sendNewPosts } from "./blog-mail.js";
import { handleBlog } from "./blog.js";
import { appImage } from "./app-images.js";
import { TEXT_ASSETS, textAsset } from "./text-assets.js";
import { handleJoin } from "./join.js";
import { handleAdminLogs, handleLog, handleMakeLog, purgeLogs, warnLogs } from "./logs.js";
import { handleAdminMembers, handleSupport } from "./support.js";
import { handleSupportQueue, isQueuePath } from "./support-queue.js";
import { adminPage } from "./admin-page.js";
import { myTicketsPage } from "./my-tickets-page.js";
import { handleAdminMessages, handleMessages, warnStorage, warnTicketStorage } from "./support-dm.js";
import { forgetVisitorDays, handleVisitor } from "./visitor.js";
import { handleAppEvents } from "./app-events.js";
import { handleBlogMe } from "./contributor.js";

const EMAIL_RE = /^[^\s@"<>()[\],;:\\]+@[^\s@"<>()[\],;:\\]+\.[^\s@"<>()[\],;:\\]{2,}$/;
const MAX_BODY = 2048;

export const json = (status, body, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

export function normalizeEmail(raw) {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const mediaType = (request) => (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();

// Non-JS form posts get a small on-brand HTML page instead of JSON, with the same status code.
const ON_LIST = "You’re on the list. We’ll send the download link the moment the first build is ready.";
const ON_LIST_CONFIRMED = "You’re on the list. Check your inbox for a confirmation.";
const FORM_MESSAGES = {
  400: "Not saved: that doesn’t look like a complete email address.",
  403: "Not saved: sign up from the form on yoke.is.",
  413: "Not saved: that submission was too large.",
  429: "Not saved: too many attempts. Wait a minute and try again.",
};
// Worker responses don't get public/_headers, so this page sends the site's policy itself.
const PAGE_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";
function formPage(status, message) {
  message ??= FORM_MESSAGES[status] || "Not saved: the waitlist isn't taking sign-ups right now. Please try again later.";
  const ok = status === 200;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${ok ? "You're on the list" : "Not saved"} · Yoke</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
  </header>
  <main id="main">
    <section class="band wrap grid" aria-labelledby="waitlist-title">
      <h1 id="waitlist-title">${ok ? "Thanks." : "Not saved."}</h1>
      <div class="body">
        <p class="status ${ok ? "is-ok" : "is-error"}">${message}</p>
        <p><a href="/${ok ? "" : "#download"}">${ok ? "Back to yoke.is" : "Back to the form"}</a></p>
      </div>
    </section>
  </main>
</body>
</html>
`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-transform", "content-security-policy": PAGE_CSP,
      "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}

// The body's bytes, or null past max bytes; stops reading there, whatever content-length says.
export async function readBounded(request, max) {
  if (Number(request.headers.get("content-length")) > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  return bytes;
}

async function readEmail(request) {
  const type = mediaType(request);
  const bytes = await readBounded(request, MAX_BODY);
  if (!bytes) return { tooLarge: true };
  const text = new TextDecoder().decode(bytes);
  if (type === "application/json") {
    try { return { email: JSON.parse(text)?.email }; } catch { return { email: null }; }
  }
  if (type === "application/x-www-form-urlencoded") {
    return { email: new URLSearchParams(text).get("email") };
  }
  return { email: null };
}

const CONFIRMATION_TEXT = `Hi,

You're on the list for Yoke for Mac. We'll send the download link the moment the first build is ready, and nothing before that.

If you didn't sign up, ignore this email and nothing else will arrive.

Yoke
https://yoke.is
`;

// A refused Resend call's error name (such as validation_error), for logs: its body can quote a recipient.
export async function resendErrorName(res) {
  const name = (await res.json().catch(() => null))?.name;
  return typeof name === "string" ? name.slice(0, 60) : "unknown";
}

// Mail via Resend, with an optional HTML alternative; skipped without RESEND_API_KEY. `kind` names the email in logs (the
// Resend id is logged, the address is not).
export async function sendMail(env, { kind, to, subject, text, html, headers, reply_to, idempotencyKey, signal }) {
  if (!env.RESEND_API_KEY) return { skipped: true };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json", ...(idempotencyKey && { "idempotency-key": idempotencyKey }) },
    body: JSON.stringify({ from: env.MAIL_FROM || "Yoke <hello@yoke.is>", to: [to], subject, text, ...(html && { html }), ...(headers && { headers }), ...(reply_to && { reply_to }) }),
    ...(signal && { signal }),
  });
  if (!res.ok) {
    console.error("resend send failed", kind, res.status, await resendErrorName(res));
    return { status: res.status };
  }
  const { id } = await res.json().catch(() => ({}));
  console.log("mail sent", kind, id);
  return { status: res.status, id };
}

export const sendConfirmation = (env, email) =>
  sendMail(env, { kind: "waitlist", to: email, subject: "You're on the list for Yoke for Mac", text: CONFIRMATION_TEXT });

export async function handleWaitlist(request, env, ctx) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  const isForm = mediaType(request) === "application/x-www-form-urlencoded";
  const fail = (status, error, extra) => (isForm ? formPage(status) : json(status, { ok: false, error }, extra));

  // Stops other websites from posting sign-ups from a visitor's browser. Non-browser clients can omit
  // Origin; the per-IP rate limit and one-email-per-address are what bound that.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail(403, "forbidden");

  // Without the salt, IP hashes could be reversed by brute force, so refuse rather than store them.
  if (!env.IP_SALT) {
    console.error("IP_SALT secret is not set");
    return fail(503, "unavailable");
  }
  const ipHash = await senderHash(request, env);
  if (env.WAITLIST_RL) {
    const { success } = await env.WAITLIST_RL.limit({ key: ipHash });
    if (!success) return fail(429, "rate_limited", { "retry-after": "60" });
  }

  const body = await readEmail(request);
  if (body.tooLarge) return fail(413, "too_large");
  const email = normalizeEmail(body.email);
  if (!email) return fail(400, "invalid_email");

  const ua = (request.headers.get("user-agent") || "").slice(0, 200);
  let inserted;
  try {
    const result = await env.DB.prepare(
      "INSERT INTO waitlist (email, created_at, ip_hash, user_agent) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(email) DO NOTHING",
    ).bind(email, new Date().toISOString(), ipHash, ua).run();
    inserted = result.meta.changes === 1;
  } catch (err) {
    console.error("waitlist insert failed", String(err));
    return fail(503, "unavailable");
  }

  // Only a first sign-up gets an email; a repeat is a silent success (idempotent, no resend spam).
  // A failed send is logged and not retried.
  // `confirmation` tells the page whether to point the visitor at their inbox: only a new sign-up with
  // sending configured gets an email. It is set before the background send finishes, so a failed send
  // (logged, not retried) still shows the inbox message.
  const confirmation = Boolean(inserted && env.RESEND_API_KEY);
  if (inserted) ctx.waitUntil(sendConfirmation(env, email).catch((err) => console.error("resend error", String(err))));

  if (isForm) return formPage(200, confirmation ? ON_LIST_CONFIRMED : ON_LIST);
  return json(200, { ok: true, confirmation });
}

// First-party path for PostHog (public/analytics.js uses api_host "/ph"): static files come from the
// assets host, everything else from ingestion. Only the endpoints posthog-js uses are relayed.
// Only an allowlist of request headers is forwarded, so cookies and credentials never reach PostHog.
// Ingestion also gets the visitor's IP, as X-Forwarded-For built from CF-Connecting-IP (a client-sent
// X-Forwarded-For is never passed on), so PostHog's GeoIP sees the visitor rather than Cloudflare. The
// project's "Discard client IP data" setting decides whether PostHog then stores it; nothing here checks it.
const POSTHOG_INGEST = "us.i.posthog.com";
const POSTHOG_ASSETS = "us-assets.i.posthog.com";
const POSTHOG_PATHS = /^\/(e|i|batch|flags|decide|static|array)(\/|$)/;
export const FORWARD_HEADERS = ["content-type", "content-encoding", "user-agent", "accept", "accept-encoding", "accept-language", "origin", "referer"];

// Analytics batches are small (no session recording); anything bigger isn't from analytics.js.
const POSTHOG_MAX_BODY = 512 * 1024;   // test/worker.test.mjs holds the same number

export async function proxyPostHog(request, url, env) {
  const path = url.pathname.slice("/ph".length);
  if (!["GET", "POST", "OPTIONS"].includes(request.method) || !POSTHOG_PATHS.test(path)) {
    return new Response("Not found", { status: 404 });
  }
  // Best effort against floods of what's sent to PostHog: only POSTs count, so loading the script and its
  // config never does; the key is only an in-memory limiter key (so a missing salt doesn't refuse
  // analytics), and a limiter error lets the request through.
  if (env.POSTHOG_RL && request.method === "POST") {
    try {
      const key = await senderHash(request, env);
      const { success } = await env.POSTHOG_RL.limit({ key });
      if (!success) return new Response("Too many requests", { status: 429, headers: { "retry-after": "60" } });
    } catch (err) {
      console.error("posthog rate limit unavailable:", err?.message ?? err);
    }
  }
  let body;
  if (request.method === "POST") {
    body = await readBounded(request, POSTHOG_MAX_BODY);
    if (!body) return new Response("Too large", { status: 413 });
  }
  const host = path.startsWith("/static/") ? POSTHOG_ASSETS : POSTHOG_INGEST;
  const headers = new Headers();
  for (const name of FORWARD_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const ip = request.headers.get("cf-connecting-ip");
  if (host === POSTHOG_INGEST && ip) headers.set("x-forwarded-for", ip);
  const upstream = await fetch(`https://${host}${path}${url.search}`, {
    method: request.method,
    headers,
    body,
  });
  const response = new Response(upstream.body, upstream);
  response.headers.delete("set-cookie");
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/app-images/")) return appImage(request, url);
    if (url.pathname.startsWith("/join/")) return handleJoin(request, env, url);
    if (url.pathname.startsWith("/logs/")) return handleLog(request, env, url);
    if (url.pathname === "/api/logs") return handleMakeLog(request, env);
    if (url.pathname === "/api/log-uploads") return handleMakeLog(request, env, { recoverable: true });
    if (url.pathname === "/blog" || (url.pathname.startsWith("/blog/") && !url.pathname.endsWith(".md"))) return handleBlog(request, env, url);
    if (Object.hasOwn(TEXT_ASSETS, url.pathname)) return textAsset(request, env, url.pathname);
    if (url.pathname === "/api/signup") return handleSignup(request, env, ctx);
    if (url.pathname === "/api/waitlist") return handleWaitlist(request, env, ctx);
    if (url.pathname === "/ph/visitor") return handleVisitor(request, env);
    if (url.pathname === "/ph/app") return handleAppEvents(request, env);
    if (url.pathname.startsWith("/ph/")) return proxyPostHog(request, url, env);
    if (url.pathname === "/changelog/") return Response.redirect(`${url.origin}/changelog${url.search}`, 301);
    if (url.pathname === "/changelog" || url.pathname === "/changelog/rss.xml") return handleChangelog(request, url, env, ctx);
    if (url.pathname === "/changelog/handled.json") return handleHandled(request, env);
    if (url.pathname === "/contributors/") return Response.redirect(`${url.origin}/contributors`, 301);
    if (url.pathname === "/contributors") return handleContributorsPage(request, env);
    if (url.pathname === "/changelog/contributors.json") return handleContributors(request, env, ctx);
    if (["/api/changelog/entries", "/api/changelog/known", "/api/changelog/releases", "/api/changelog/downloads", "/api/changelog/credits"].includes(url.pathname)) return handleChangelogApi(request, env, url);
    if (url.pathname === "/api/changelog/subscribe") return handleSubscribe(request, env, ctx);
    if (url.pathname === "/api/blog/subscribe") return handleSubscribe(request, env, ctx, "blog");
    if (url.pathname === "/api/blog/me") return handleBlogMe(request, env);
    if (url.pathname === "/changelog/confirm") return handleSubscription(request, env, url, "confirm");
    if (url.pathname === "/changelog/unsubscribe") return handleSubscription(request, env, url, "unsubscribe");
    if (url.pathname === "/api/admin/digest") {
      if (!env.ADMIN_TOKEN) return json(503, { ok: false, error: "unavailable" });
      if (!isAdmin(request, env)) return json(401, { ok: false, error: "unauthorized" });
      return handleDigest(request, env, url);
    }
    if (url.pathname === "/admin" || url.pathname === "/admin/") return adminPage(request, env);
    if (url.pathname === "/support/mine" || url.pathname === "/support/mine/") return myTicketsPage(request, env);
    if (url.pathname.startsWith("/api/support/") && isQueuePath(url.pathname.slice("/api/support".length))) {
      return handleSupportQueue(request, env, ctx, url.pathname.slice("/api/support".length));
    }
    if (url.pathname === "/api/support/messages" || url.pathname.startsWith("/api/support/messages/")) return handleMessages(request, env, url);
    if (url.pathname.startsWith("/api/support/")) return handleSupport(request, env, url);
    if (url.pathname === "/api/admin/logs") return handleAdminLogs(request, env);
    if (url.pathname === "/api/admin/cs-members" || url.pathname.startsWith("/api/admin/cs-members/")) return handleAdminMembers(request, env, url.pathname.slice("/api/admin/cs-members".length));
    if (url.pathname === "/api/admin/messages") return handleAdminMessages(request, env);
    if (url.pathname.startsWith("/api/tickets") || url.pathname.startsWith("/api/admin/")) return handleTickets(request, env, ctx, url);
    if (url.pathname.startsWith("/api/")) return json(404, { ok: false, error: "not_found" });
    return env.ASSETS.fetch(request);
  },
  // Mail to the address in TICKET_REPLY_TO, once Email Routing sends it here.
  email: handleTicketEmail,
  // Two crons (wrangler.toml): the daily stats email and ticket retention, and every 15 minutes release
  // changelog email and new blog posts by email. Both delete expired log links.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(forgetVisitorDays(env).catch((err) => console.error("visitor day purge failed:", err?.message ?? err)));
    ctx.waitUntil(purgeLogs(env).catch((err) => console.error("log purge failed:", err?.message ?? err)));
    if (event.cron === DIGEST_CRON) {
      ctx.waitUntil(maybePurge(env).catch((err) => console.error("ticket purge failed:", err?.message ?? err)));
      ctx.waitUntil(sendDigest(env).then(
        (r) => console.log("digest", r.id ? `sent ${r.id}` : JSON.stringify(r)),
        (err) => console.error("digest failed:", err?.message ?? err)));
      return;
    }
    // Mails when support messages, tickets or log links are running out of room.
    ctx.waitUntil(warnStorage(env).catch((err) => console.error("message storage warning failed:", err?.message ?? err)));
    ctx.waitUntil(warnTicketStorage(env).catch((err) => console.error("ticket storage warning failed:", err?.message ?? err)));
    ctx.waitUntil(warnLogs(env).catch((err) => console.error("log link warning failed:", err?.message ?? err)));
    ctx.waitUntil(sendReleases(env).then(
      (r) => {
        if (r.failed) console.error("changelog mail:", r.failed, "subscribers not reached; retried next run");
      },
      (err) => console.error("changelog mail failed:", err?.message ?? err)));
    ctx.waitUntil(sendNewPosts(env).then(
      (r) => {
        if (r.failed) console.error("blog mail:", r.failed, "subscribers not reached; retried next run");
      },
      (err) => console.error("blog mail failed:", err?.message ?? err)));
    ctx.waitUntil(postNewToX(env).then(
      (r) => { if (r.posted || r.failed) console.log("X posts", JSON.stringify(r)); },
      (err) => console.error("posting to X failed:", err?.message ?? err)));
    ctx.waitUntil(postNewToLinkedIn(env).then(
      (r) => { if (r.posted || r.failed) console.log("LinkedIn posts", JSON.stringify(r)); },
      (err) => console.error("posting to LinkedIn failed:", err?.message ?? err)));
  },
};
