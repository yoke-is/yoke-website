// Changelog and blog email: one list, with a topic per kind of mail. Subscribe by email (a confirm link,
// since yoke.is has no sign-in yet), one-click unsubscribe in every email, and a cron that emails new
// entries to confirmed subscribers.
//
//   POST /api/changelog/subscribe          {email} as JSON or a form; always answers "check your inbox"
//   POST /api/blog/subscribe               the same, for new blog posts (src/blog-mail.js sends them)
//   GET  /changelog/confirm?token=…        a page with a Confirm button (mail scanners follow links, so
//   POST /changelog/confirm                 only the button's POST changes anything)
//   GET  /changelog/unsubscribe?token=…    a page with an Unsubscribe button
//   POST /changelog/unsubscribe            the button, and RFC 8058 one-click from the mail client
//
// A site with sign-in could email signed-in users one email per entry. Here a run sends each subscriber one email
// with every entry that's new to them (yoke-is/yoke's changelog sync sends at most 10 a run as news).

import { json, normalizeEmail, resendErrorName, sendMail, sha256Hex } from "./worker.js";

const SITE = "https://yoke.is";
const MAX_BODY = 2048;
const RESEND_COOLDOWN_MS = 10 * 60 * 1000;   // one confirm email per address per 10 minutes
const ENTRIES_PER_MAIL = 20;
const BATCH = 99;    // Resend takes 100 a call; D1 binds 100 parameters, and a claim needs one more
const TOKEN_RE = /^[0-9a-f]{64}$/;
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
// Each topic is 'none', 'asked' (waiting on the confirm link) or 'on' (migrations/0010_blog_mail.sql).
// A confirmed address is mailed a topic only while it is 'on'.
export const TOPICS = {
  changelog: { what: "what's new in Yoke, when it ships", subject: "Confirm Yoke changelog emails", home: "/changelog", back: "Back to the changelog" },
  blog: { what: "new posts on the Yoke blog", subject: "Confirm Yoke blog emails", home: "/blog", back: "Back to the blog" },
};
const SITE_HOME = { home: "/", back: "Back to yoke.is" };
// The topics a confirm click would turn on.
const askedTopics = (r) => Object.keys(TOPICS).filter((t) => r[t] === "asked" || (r[t] === "on" && r.status !== "confirmed"));
const mediaType = (request) => (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();

function page(status, title, body, topic = null) {
  const back = TOPICS[topic] ?? SITE_HOME;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · Yoke</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
  </header>
  <main id="main">
    <section class="band wrap grid" aria-labelledby="mail-title">
      <h1 id="mail-title">${esc(title)}</h1>
      <div class="body">
${body}
        <p><a href="${back.home}">${back.back}</a></p>
      </div>
    </section>
  </main>
</body>
</html>
`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-transform", "content-security-policy": CSP,
      "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
    },
  });
}

// ---- Subscribe ----------------------------------------------------------------------------------------

const CHECK_INBOX = "Check your inbox for a link to confirm. Nothing else is sent until you do.";
const SUBSCRIBE_ERRORS = {
  400: "Not subscribed: that doesn’t look like a complete email address.",
  403: "Not subscribed: subscribe from the form on yoke.is.",
  413: "Not subscribed: that submission was too large.",
  429: "Not subscribed: too many attempts. Wait a minute and try again.",
  503: "Not subscribed: email updates aren’t available right now. Please try again later.",
};

// The body as text, or null past MAX_BODY bytes; stops reading there, whatever content-length says.
async function readBounded(request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function readEmail(request) {
  const text = await readBounded(request);
  if (text === null) return { tooLarge: true };
  const type = mediaType(request);
  if (type === "application/json") {
    try { return { email: JSON.parse(text)?.email }; } catch { return { email: null }; }
  }
  if (type === "application/x-www-form-urlencoded") return { email: new URLSearchParams(text).get("email") };
  return { email: null };
}

const confirmText = (token, topic, asked) => `Hi,

Someone, hopefully you, asked to get ${asked.map((t) => TOPICS[t].what).join(", and ")} by email.

Confirm here:
${SITE}/changelog/confirm?token=${token}

If it wasn't you, ignore this email and nothing else will arrive.

Yoke
${SITE}${TOPICS[topic].home}
`;

export async function handleSubscribe(request, env, ctx, topic = "changelog") {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  const isForm = mediaType(request) === "application/x-www-form-urlencoded";
  const fail = (status, error, extra) => (isForm
    ? page(status, "Not subscribed", `        <p class="status is-error">${SUBSCRIBE_ERRORS[status]}</p>`, topic)
    : json(status, { ok: false, error }, extra));

  // As for the waitlist: other websites can't subscribe a visitor from their browser.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail(403, "forbidden");
  if (!env.IP_SALT || !env.RESEND_API_KEY) return fail(503, "unavailable");
  const ipHash = await sha256Hex(`${env.IP_SALT}:${request.headers.get("cf-connecting-ip") || "unknown"}`);
  if (env.WAITLIST_RL) {
    const { success } = await env.WAITLIST_RL.limit({ key: `changelog:${ipHash}` });
    if (!success) return fail(429, "rate_limited", { "retry-after": "60" });
  }
  const body = await readEmail(request);
  if (body.tooLarge) return fail(413, "too_large");
  const email = normalizeEmail(body.email);
  if (!email) return fail(400, "invalid_email");

  try {
    await requestConfirmation(env, ctx, email, ipHash, topic);
  } catch (err) {
    console.error("changelog subscribe failed", String(err));
    return fail(503, "unavailable");
  }
  if (isForm) return page(200, "Almost there", `        <p class="status is-ok">${CHECK_INBOX}</p>`, topic);
  return json(200, { ok: true, message: CHECK_INBOX });
}

// Shares the confirmation cooldown and unsubscribe identity across sign-up surfaces.
export async function requestConfirmation(env, ctx, email, ipHash, topic = "changelog") {
  if (!TOPICS[topic]) throw new Error(`unknown topic ${topic}`);
  const other = topic === "blog" ? "changelog" : "blog";
  const now = new Date();
  let send = null;
  let asked = [topic];
  try {
    await env.DB.prepare(
      `INSERT INTO changelog_subscribers (email, token, status, created_at, ip_hash, ${topic}, ${other}) ` +
      "VALUES (?1, ?2, 'pending', ?3, ?4, 'asked', 'none') ON CONFLICT(email) DO NOTHING",
    ).bind(email, newToken(), now.toISOString(), ipHash).run();
    // The topic is asked for. Newly asking clears the cooldown in the same write, so the new topic gets
    // its own link at once, and only the request that made the change can clear it: at most one extra
    // email per topic. Asking again for an asked topic waits like any repeat.
    await env.DB.prepare(`UPDATE changelog_subscribers SET ${topic} = 'asked', confirm_sent_at = NULL WHERE email = ?1 AND ${topic} = 'none'`)
      .bind(email).run();
    // Unsubscribing sets every topic to 'none'; an unsubscribed address with a topic still 'on' was
    // unsubscribed before topics existed, so that topic doesn't come back unasked.
    await env.DB.prepare(`UPDATE changelog_subscribers SET ${other} = 'none' WHERE email = ?1 AND status = 'unsubscribed' AND ${other} = 'on'`)
      .bind(email).run();
    // An address already confirmed for this topic gets nothing (the answer is the same, so the form doesn't
    // reveal who subscribes). Anyone else gets a confirm link, at most once per cooldown, claimed so two
    // posts send one email.
    const cutoff = new Date(now.getTime() - RESEND_COOLDOWN_MS).toISOString();
    const claimed = await env.DB.prepare(
      `UPDATE changelog_subscribers SET confirm_sent_at = ?1 WHERE email = ?2 AND (status != 'confirmed' OR ${topic} != 'on') ` +
      "AND (confirm_sent_at IS NULL OR confirm_sent_at < ?3) RETURNING token, status, changelog, blog",
    ).bind(now.toISOString(), email, cutoff).all();
    const r = claimed.results[0];
    send = r?.token ?? null;
    if (r) asked = askedTopics(r);
  } catch (err) {
    console.error("changelog subscribe failed", String(err));
    throw err;
  }
  if (send) {
    // A send that fails frees the cooldown, so trying again sends the link.
    const release = () => env.DB.prepare("UPDATE changelog_subscribers SET confirm_sent_at = NULL WHERE email = ?1 AND confirm_sent_at = ?2")
      .bind(email, now.toISOString()).run();
    ctx.waitUntil(sendMail(env, { kind: `${topic}-confirm`, to: email, subject: asked.length === 1 ? TOPICS[asked[0]].subject : "Confirm Yoke emails", text: confirmText(send, topic, asked) })
      .then((r) => (r.status >= 200 && r.status < 300 ? null : release()), (err) => { console.error("resend error", String(err)); return release(); })
      .catch((err) => console.error("changelog confirm release failed", String(err))));
  }
}

// ---- Confirm and unsubscribe --------------------------------------------------------------------------

const ACTIONS = {
  // Every asked topic turns on. A topic that was already on keeps its place (confirmed_at and
  // sent_through for the changelog, blog_sent_through for the blog); one newly on starts from now, so
  // nobody is mailed what came out before they asked for it. (SET reads the row as it was.)
  confirm: {
    title: "Confirm Yoke emails", button: "Confirm",
    ask: (asked) => `Get ${asked.length ? asked.map((t) => TOPICS[t].what).join(", and ") : "the Yoke emails you asked for"} by email.`,
    sql: "UPDATE changelog_subscribers SET status = 'confirmed', unsubscribed_at = NULL, " +
      "confirmed_at = CASE WHEN status = 'confirmed' AND changelog = 'on' THEN confirmed_at ELSE ?2 END, " +
      "sent_through = CASE WHEN status = 'confirmed' AND changelog = 'on' THEN sent_through ELSE (SELECT coalesce(max(created_at), '') FROM changelog_entries) END, " +
      "blog_sent_through = CASE WHEN status = 'confirmed' AND blog = 'on' THEN blog_sent_through ELSE (SELECT coalesce(max(first_seen_at), '') FROM blog_posts) END, " +
      "changelog = CASE WHEN changelog = 'asked' THEN 'on' ELSE changelog END, blog = CASE WHEN blog = 'asked' THEN 'on' ELSE blog END " +
      "WHERE token = ?1 AND (changelog = 'asked' OR blog = 'asked' OR (status != 'confirmed' AND (changelog = 'on' OR blog = 'on')))",
    done: ["You’re subscribed", "You’ll get the Yoke emails you asked for. Every email has a link to stop them."],
  },
  unsubscribe: {
    title: "Unsubscribe", button: "Unsubscribe",
    ask: () => "Stop getting Yoke emails: the changelog and new blog posts.",
    sql: "UPDATE changelog_subscribers SET status = 'unsubscribed', unsubscribed_at = ?2, changelog = 'none', blog = 'none' WHERE token = ?1 AND status != 'unsubscribed'",
    done: ["You’re unsubscribed", "No more Yoke emails will be sent to you. The changelog, the blog and their RSS feeds are still here."],
  },
};
const BAD_LINK = "That link isn’t valid. It may have been copied only in part.";
const NOTHING_TO_CONFIRM = "There’s nothing left to confirm: this address unsubscribed since that link was sent. To get emails again, subscribe on yoke.is.";

export async function handleSubscription(request, env, url, action) {
  const a = ACTIONS[action];
  if (request.method === "GET" || request.method === "HEAD") {
    const token = url.searchParams.get("token") || "";
    if (!TOKEN_RE.test(token)) return page(400, a.title, `        <p class="status is-error">${BAD_LINK}</p>`);
    // Say what confirming turns on. Reading changes nothing, so a mail scanner's GET stays harmless.
    let asked = [];
    if (action === "confirm") {
      try {
        const r = await env.DB.prepare("SELECT status, changelog, blog FROM changelog_subscribers WHERE token = ?1").bind(token).first();
        if (r) asked = askedTopics(r);
        if (r && nothingToConfirm(r)) return page(410, a.title, `        <p class="status is-error">${NOTHING_TO_CONFIRM}</p>`);
      } catch (err) {
        console.error("changelog confirm lookup failed", String(err));
      }
    }
    return page(200, a.title, `        <p>${esc(a.ask(asked))}</p>
        <form method="post" action="/changelog/${action}">
          <input type="hidden" name="token" value="${esc(token)}">
          <button type="submit" class="cl-button">${a.button}</button>
        </form>`, backTo(action, asked));
  }
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD, POST" } });
  // The button posts the token in the form; RFC 8058 one-click posts "List-Unsubscribe=One-Click" to the
  // link from the email's header, so the token is in the query.
  let token = url.searchParams.get("token") || "";
  if (mediaType(request) === "application/x-www-form-urlencoded") {
    const text = await readBounded(request);
    if (text === null) return page(413, a.title, `        <p class="status is-error">That request was too large.</p>`);
    token = new URLSearchParams(text).get("token") || token;
  }
  if (!TOKEN_RE.test(token)) return page(400, a.title, `        <p class="status is-error">${BAD_LINK}</p>`);
  let asked;
  try {
    const found = await env.DB.prepare("SELECT status, changelog, blog FROM changelog_subscribers WHERE token = ?1").bind(token).first();
    if (!found) return page(404, a.title, `        <p class="status is-error">${BAD_LINK}</p>`);
    asked = askedTopics(found);
    await env.DB.prepare(a.sql).bind(token, new Date().toISOString()).run();
    // The page reports the row after the write, so an unsubscribe landing in between isn't shown as subscribed.
    const now = action === "confirm" && await env.DB.prepare("SELECT status, changelog, blog FROM changelog_subscribers WHERE token = ?1").bind(token).first();
    if (action === "confirm" && (!now || nothingToConfirm(now))) return page(410, a.title, `        <p class="status is-error">${NOTHING_TO_CONFIRM}</p>`);
  } catch (err) {
    console.error(`changelog ${action} failed`, String(err));
    return page(503, a.title, `        <p class="status is-error">That didn’t go through. Please try again in a minute.</p>`);
  }
  return page(200, a.done[0], `        <p class="status is-ok">${a.done[1]}</p>`, backTo(action, asked));
}

// Confirming again is fine; a link with nothing left to turn on (used after an unsubscribe) is not.
const nothingToConfirm = (r) => !askedTopics(r).length && !(r.status === "confirmed" && (r.changelog === "on" || r.blog === "on"));

// Confirming one topic leads back to it; anything else to the home page.
const backTo = (action, asked) => (action === "confirm" && asked.length === 1 ? asked[0] : null);

// ---- New entries by email -----------------------------------------------------------------------------

export function entryText(e) {
  return [e.title, "", e.summary, ...(e.bullets.length ? ["", ...e.bullets.map((b) => `- ${b}`)] : []), "", `${SITE}/changelog?item=${e.slug}`].join("\n");
}

// One email: every entry that's news to this subscriber, newest first, at most ENTRIES_PER_MAIL of them.
export function digestMail(entries, token) {
  const shown = entries.slice(0, ENTRIES_PER_MAIL);
  const more = entries.length - shown.length;
  const subject = entries.length === 1 ? `New in Yoke: ${entries[0].title}` : `${entries.length} new things in Yoke`;
  const unsubscribe = `${SITE}/changelog/unsubscribe?token=${token}`;
  const text = `${shown.map(entryText).join("\n\n---\n\n")}
${more > 0 ? `\n…and ${more} more.\n` : ""}
Everything that ships: ${SITE}/changelog

You get this because you subscribed to Yoke's changelog. Unsubscribe: ${unsubscribe}
`;
  return { subject, text, headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
}

// Resend's batch endpoint. Permissive validation sends the good emails when some addresses are refused,
// so one bad address can't hold up everyone else's; the refusals are logged.
export async function sendBatch(env, emails, key) {
  const res = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json", "x-batch-validation": "permissive",
      "idempotency-key": key,
    },
    body: JSON.stringify(emails),
  });
  if (!res.ok) throw new Error(`resend batch: HTTP ${res.status} ${await resendErrorName(res)}`);
  const body = await res.json().catch(() => ({}));
  const refused = Array.isArray(body.errors) ? body.errors.length : 0;
  if (refused) console.error("changelog mail refused", refused, "of", emails.length);
  return emails.length - refused;
}

// Emails each confirmed subscriber the news entries (not backfill) after their place, then moves their
// place to the newest entry. Each batch of subscribers is claimed before its send and given back if the
// send fails, so a failure never repeats mail that went out and never skips mail that didn't. (A run
// killed between claim and send skips that batch: at most once, never twice.)
export async function sendNewEntries(env) {
  if (!env.RESEND_API_KEY) return { skipped: "no RESEND_API_KEY" };
  const newest = (await env.DB.prepare("SELECT coalesce(max(created_at), '') AS at FROM changelog_entries").first()).at;
  const { results: subs } = await env.DB.prepare(
    "SELECT id, email, token, sent_through FROM changelog_subscribers WHERE status = 'confirmed' AND changelog = 'on' AND sent_through < ?1 ORDER BY sent_through, id",
  ).bind(newest).all();
  if (!subs.length) return { subscribers: 0, sent: 0 };
  const { results: rows } = await env.DB.prepare(
    "SELECT created_at, slug, title, summary, bullets FROM changelog_entries WHERE created_at > ?1 AND created_at <= ?2 AND notified_at IS NULL ORDER BY shipped_at DESC",
  ).bind(subs[0].sent_through, newest).all();
  const news = rows.map((r) => ({ at: r.created_at, slug: r.slug, title: r.title, summary: r.summary, bullets: JSON.parse(r.bullets) }));
  const from = env.MAIL_FROM || "Yoke <hello@yoke.is>";
  let sent = 0, failed = 0, lost = 0;
  for (let i = 0; i < subs.length; i += BATCH) {
    const part = subs.slice(i, i + BATCH);
    const ids = part.map((s) => s.id);
    const marks = ids.map(() => "?").join(",");
    const { results: claimed } = await env.DB.prepare(
      `UPDATE changelog_subscribers SET sent_through = ?1 WHERE id IN (${marks}) AND status = 'confirmed' AND changelog = 'on' AND sent_through < ?1 RETURNING id`,
    ).bind(newest, ...ids).all();
    const mine = new Set(claimed.map((r) => r.id));
    const emails = part.filter((s) => mine.has(s.id))
      .map((s) => ({ s, entries: news.filter((e) => e.at > s.sent_through) }))
      .filter((x) => x.entries.length)
      .map(({ s, entries }) => ({ from, to: [s.email], ...digestMail(entries, s.token) }));
    if (!emails.length) continue;
    // The key is the emails themselves, so a retry of the same mail after a lost answer isn't delivered
    // twice (Resend keeps keys for 24 hours), and changed mail never collides with an old key.
    const key = `changelog-${(await sha256Hex(JSON.stringify(emails))).slice(0, 40)}`;
    try {
      sent += await sendBatch(env, emails, key);
    } catch (err) {
      failed += emails.length;
      console.error("changelog mail failed:", err.message);
      // Each subscriber goes back to where they were.
      try {
        await env.DB.batch(part.filter((s) => mine.has(s.id)).map((s) => env.DB.prepare(
          "UPDATE changelog_subscribers SET sent_through = ?1 WHERE id = ?2 AND sent_through = ?3").bind(s.sent_through, s.id, newest)));
      } catch (undo) {
        failed -= emails.length;
        lost += emails.length;
        console.error("changelog mail: could not give back", emails.length, "subscribers; they miss this mail:", undo.message);
      }
    }
  }
  console.log("changelog mail sent to", sent, "subscribers", failed ? `(${failed} failed, retried next run)` : "");
  return { subscribers: subs.length, sent, failed, ...(lost && { lost }) };
}
