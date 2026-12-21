// New blog posts by email, to addresses confirmed for the list's blog topic (src/changelog-mail.js).
//
// The deployed site lists its posts at /blog/posts.json (tools/blog.mjs). Each run records slugs it
// hasn't seen in blog_posts and mails confirmed blog subscribers every post first seen after their
// place. A slug is recorded once, so publishing mails a post and editing it never does. Posts live
// before the first enabled run, and posts already old when first listed, are recorded as history
// (first_seen_at = '') and never mailed.

import { sha256Hex } from "./worker.js";
import { sendBatch } from "./changelog-mail.js";

const SITE = "https://yoke.is";
const BATCH = 99;              // as for the changelog: Resend's 100 a call, D1's 100 bound parameters
const POSTS_PER_MAIL = 5;
const FRESH_MS = 14 * 24 * 60 * 60 * 1000;   // a post dated longer ago than this is a backfill, not news
const SLUG_RE = /^[a-z0-9-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// A YYYY-MM-DD that names a real day: 2026-13-45 doesn't parse, and 2026-02-30 parses but rolls over.
function realDate(d) {
  if (!DATE_RE.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

const hasSlug = (p) => !!p && typeof p.slug === "string" && SLUG_RE.test(p.slug);

// The listed entries (each with a usable slug) and the readable posts among them.
async function livePosts(env) {
  const res = await env.ASSETS.fetch(new Request(`${SITE}/blog/posts.json`));
  if (!res.ok) throw new Error(`blog posts.json: HTTP ${res.status}`);
  let list;
  try { list = await res.json(); } catch { throw new Error("blog posts.json: not JSON"); }
  if (!Array.isArray(list)) throw new Error("blog posts.json: not a list");
  const listed = list.filter(hasSlug);
  const valid = listed.filter((p) => typeof p.title === "string" && typeof p.description === "string" && realDate(p.date));
  const ok = new Set(valid);
  for (const p of list) if (!ok.has(p)) console.error("blog mail: skipping an unreadable posts.json entry", JSON.stringify(p)?.slice(0, 200));
  // No usable slug at all means a format change, not an empty blog: stop before activation records nothing.
  if (list.length && !listed.length) throw new Error("blog posts.json: no readable posts");
  return { listed, valid };
}

export function postMail(posts, token) {
  const shown = posts.slice(0, POSTS_PER_MAIL);
  const more = posts.length - shown.length;
  const unsubscribe = `${SITE}/changelog/unsubscribe?token=${token}`;
  const subject = posts.length === 1 ? `New on the Yoke blog: ${posts[0].title}` : `${posts.length} new posts on the Yoke blog`;
  const text = `${shown.map((p) => [p.title, "", p.description, "", `${SITE}/blog/${p.slug}`].join("\n")).join("\n\n---\n\n")}
${more > 0 ? `\n…and ${more} more.\n` : ""}
Every post: ${SITE}/blog

You get this because you subscribed to new posts on the Yoke blog. Unsubscribe: ${unsubscribe}
`;
  return { subject, text, headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
}

export async function sendNewPosts(env) {
  if (env.BLOG_MAIL_ENABLED !== "true") return { skipped: "blog mail disabled" };
  if (!env.RESEND_API_KEY) return { skipped: "no RESEND_API_KEY" };
  const { listed, valid: live } = await livePosts(env);
  const now = new Date();
  const firstRun = !(await env.DB.prepare("SELECT 1 FROM blog_mail_activation WHERE id = 1").first());
  const known = new Set((await env.DB.prepare("SELECT slug FROM blog_posts").all()).results.map((r) => r.slug));
  const fresh = (p) => now.getTime() - Date.parse(`${p.date}T00:00:00Z`) <= FRESH_MS;
  // The first run records everything listed as history, readable or not, so fixing an entry later
  // never makes an old post news. After that only readable posts are recorded, so a post is mailed
  // once its entry is fixed.
  const added = (firstRun ? listed : live).filter((p) => !known.has(p.slug));
  for (const p of added) if (!firstRun && !fresh(p)) console.log("blog mail: not mailing", p.slug, "- dated", p.date, "when first listed");
  // One transaction: the activation row commits with the history it marks, or neither does.
  const writes = added.map((p) => env.DB.prepare(
    "INSERT INTO blog_posts (slug, title, first_seen_at) VALUES (?1, ?2, ?3) ON CONFLICT(slug) DO NOTHING",
  ).bind(p.slug, typeof p.title === "string" ? p.title : "", !firstRun && fresh(p) ? now.toISOString() : ""));
  if (firstRun) writes.push(env.DB.prepare("INSERT INTO blog_mail_activation (id, started_at) VALUES (1, ?1) ON CONFLICT DO NOTHING").bind(now.toISOString()));
  if (writes.length) await env.DB.batch(writes);

  const newest = (await env.DB.prepare("SELECT coalesce(max(first_seen_at), '') AS at FROM blog_posts").first()).at;
  const { results: subs } = await env.DB.prepare(
    "SELECT id, email, token, blog_sent_through FROM changelog_subscribers WHERE status = 'confirmed' AND blog = 'on' AND blog_sent_through < ?1 ORDER BY blog_sent_through, id",
  ).bind(newest).all();
  if (!subs.length) return { subscribers: 0, sent: 0 };
  // The title and text sent are the deployed ones, as the post reads now.
  const bySlug = new Map(live.map((p) => [p.slug, p]));
  const { results: rows } = await env.DB.prepare(
    "SELECT slug, first_seen_at FROM blog_posts WHERE first_seen_at > ?1 AND first_seen_at <= ?2 ORDER BY first_seen_at DESC, slug",
  ).bind(subs[0].blog_sent_through, newest).all();
  const news = rows.filter((r) => bySlug.has(r.slug)).map((r) => ({ at: r.first_seen_at, ...bySlug.get(r.slug) }));
  const from = env.MAIL_FROM || "Yoke <hello@yoke.is>";
  let sent = 0, failed = 0;
  for (let i = 0; i < subs.length; i += BATCH) {
    const part = subs.slice(i, i + BATCH);
    const ids = part.map((s) => s.id);
    // Claimed before the send and given back if it fails, as in sendNewEntries: never twice, and a
    // failure is retried next run.
    const { results: claimed } = await env.DB.prepare(
      `UPDATE changelog_subscribers SET blog_sent_through = ?1 WHERE id IN (${ids.map(() => "?").join(",")}) AND status = 'confirmed' AND blog = 'on' AND blog_sent_through < ?1 RETURNING id`,
    ).bind(newest, ...ids).all();
    const mine = part.filter((s) => claimed.some((r) => r.id === s.id));
    const emails = mine.map((s) => ({ s, posts: news.filter((p) => p.at > s.blog_sent_through) }))
      .filter((x) => x.posts.length)
      .map(({ s, posts }) => ({ from, to: [s.email], ...postMail(posts, s.token) }));
    if (!emails.length) continue;
    const key = `blog-${(await sha256Hex(JSON.stringify(emails))).slice(0, 40)}`;
    try {
      sent += await sendBatch(env, emails, key);
    } catch (err) {
      failed += emails.length;
      console.error("blog mail failed:", err.message);
      await env.DB.batch(mine.map((s) => env.DB.prepare(
        "UPDATE changelog_subscribers SET blog_sent_through = ?1 WHERE id = ?2 AND blog_sent_through = ?3").bind(s.blog_sent_through, s.id, newest)))
        .catch((undo) => console.error("blog mail: could not give back", mine.length, "subscribers; they miss this mail:", undo.message));
    }
  }
  console.log("blog mail sent to", sent, "subscribers", failed ? `(${failed} failed, retried next run)` : "");
  return { subscribers: subs.length, sent, failed };
}
