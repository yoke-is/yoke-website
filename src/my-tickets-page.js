// yoke.is/support/mine: a signed-in person's own tickets and each one's status. The page holds no data:
// public/my-tickets.js signs in with Clerk in the browser and calls /api/support/my-tickets, which lists
// only the caller's tickets (src/support.js myTickets). Served here, as yoke.is/admin is, for Clerk's script.

import { trustedIssuers } from "./identity.js";
import { clerkPageHeaders, clerkScript } from "./admin-page.js";

export function myTicketsPage(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const issuer = trustedIssuers(env)[0];
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Your tickets · Yoke</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  ${clerkScript(issuer)}
  <script src="/my-tickets.js" defer></script>
</head>
<body>
  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
  </header>
  <main id="main">
    <section class="band wrap" aria-labelledby="mine-title">
      <h1 id="mine-title">Your tickets</h1>
      <p id="mine-status" class="dl-note" role="status" aria-live="polite">Loading…</p>
      <ol id="mine-list" class="queue-list"></ol>
      <p><a href="/support">Open a new ticket</a></p>
    </section>
  </main>
</body>
</html>
`;
  return new Response(request.method === "HEAD" ? null : html, { headers: clerkPageHeaders(issuer) });
}
