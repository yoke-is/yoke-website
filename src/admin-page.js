// yoke.is/admin: the customer success group's support queue, and a line saying whether whoever is signed in
// may work on the blog. The page holds no data: public/admin.js signs in with Clerk in the browser, then
// calls /api/support/*, which checks the group on every call, so anyone else sees the API's refusal. It
// calls /api/blog/me for the blog's line. It is served here rather than from public/ because it loads
// Clerk's script from the trusted issuer, which the site-wide policy in public/_headers doesn't allow.

import { trustedIssuers } from "./identity.js";

// A Clerk publishable key is its Frontend API host plus "$", base64-encoded without padding, so the
// issuer gives it.
export const publishableKey = (issuer) => `pk_live_${btoa(`${new URL(issuer).host}$`).replace(/=+$/, "")}`;

const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The headers of a page that signs in with Clerk from `issuer` (none: no Clerk loads). */
export const clerkPageHeaders = (issuer) => ({
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  "content-security-policy": `default-src 'self'; script-src 'self'${issuer ? ` ${issuer}` : ""}; ` +
    `connect-src 'self'${issuer ? ` ${issuer}` : ""}; worker-src 'self' blob:; style-src 'self'; img-src 'self' data:; ` +
    "form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
});

/** The tag that loads Clerk's script from `issuer`, or nothing without one. */
export const clerkScript = (issuer) => issuer
  ? `<script defer crossorigin="anonymous" data-clerk-publishable-key="${escape(publishableKey(issuer))}" src="${escape(issuer)}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script>`
  : "";

export function adminPage(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const issuer = trustedIssuers(env)[0];
  const headers = clerkPageHeaders(issuer);
  const clerk = clerkScript(issuer);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Support queue · Yoke</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  ${clerk}
  <script src="/admin.js" defer></script>
</head>
<body>
  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
  </header>
  <main id="main">
    <section class="band wrap" aria-labelledby="queue-title">
      <h1 id="queue-title">Support queue</h1>
      <p id="admin-status" class="dl-note" role="status" aria-live="polite">Loading…</p>
      <p id="blog-access" class="dl-note" role="status" aria-live="polite"></p>
      <div id="queue" hidden>
        <label class="queue-view">Show
          <select id="queue-view">
            <option value="open">Open</option>
            <option value="awaiting_support">Needs a reply</option>
            <option value="awaiting_user">Waiting on the person</option>
            <option value="resolved">Resolved</option>
          </select>
        </label>
        <ol id="queue-list" class="queue-list"></ol>
        <p><button id="queue-more" class="button queue-more" type="button" hidden>Load more</button></p>
        <p id="queue-status" class="status" role="status" aria-live="polite"></p>
      </div>
      <article id="ticket" class="queue-ticket" hidden>
        <p><a href="#" id="ticket-back">Back to the queue</a></p>
        <h2 id="ticket-subject"></h2>
        <p id="ticket-meta" class="dl-note"></p>
        <form id="status-form" class="ticket-form queue-status">
          <label>Status
            <select name="status">
              <option value="awaiting_support">Needs a reply</option>
              <option value="awaiting_user">Waiting on the person</option>
              <option value="resolved">Resolved</option>
            </select>
          </label>
          <button class="button" type="submit">Change status</button>
        </form>
        <img id="ticket-picture" class="ticket-picture" alt="The part of Yoke's window this ticket is about" hidden>
        <p id="ticket-older" class="dl-note" hidden></p>
        <ol id="ticket-thread" class="thread"></ol>
        <form id="reply-form" class="ticket-form">
          <label>Reply as Yoke (emailed to the person) <textarea name="message" required maxlength="8000" rows="6"></textarea></label>
          <button class="button" type="submit">Send reply</button>
        </form>
        <p id="ticket-status" class="status" role="status" aria-live="polite"></p>
      </article>
    </section>
  </main>
</body>
</html>
`;
  return new Response(request.method === "HEAD" ? null : html, { headers });
}
