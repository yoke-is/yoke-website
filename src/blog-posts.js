// The blog's posts: those in blog/*.md, listed in the deployed /blog/files.json (tools/blog.mjs), and
// those kept in the database (migrations/0030_posts.sql), drafts included. Nothing here checks who is
// asking: callers do. A post's text is never logged.

import { markdown } from "./blog-render.js";
import { webpDimensions } from "./webp.js";

const SITE = "https://yoke.is";
export const TYPES = ["short", "article"];
export const FORMATS = ["post", "live-log"];
export const CATEGORIES = ["Product", "Engineering", "Learnings", "Scaling", "Field notes", "Announcements"];
/** How long a newly published post stays out of lists, the feed, email and social posts. */
export const WINDOW_MS = 10 * 60 * 1000;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX = { slug: 80, title: 200, description: 500, author: 80, role: 80, image_alt: 500, body: 100_000 };
const pacificDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });

/** A refusal to show the person: `code` for the program, the message for them. */
export class PostError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const refuse = (code, message) => { throw new PostError(code, message); };

const asset = (env, path) => env.ASSETS.fetch(new Request(`${SITE}${path}`));

/** The posts kept as files, without their text. Throws when the list can't be read. */
async function filePosts(env) {
  const res = await asset(env, "/blog/files.json");
  if (!res.ok) throw new Error(`blog files.json: HTTP ${res.status}`);
  let list;
  try { list = await res.json(); } catch { throw new Error("blog files.json: not JSON"); }
  if (!Array.isArray(list)) throw new Error("blog files.json: not a list");
  return list;
}

const LISTED = "p.slug, p.published_at, r.type, r.format, r.category, r.title, r.description, r.author, r.role, r.image, r.image_alt, r.image_width, r.image_height, r.card";
const PUBLIC = "FROM posts p JOIN post_revisions r ON r.post_id = p.id AND r.number = p.published_revision WHERE p.status = 'published'";
const shown = (row) => ({ ...row, date: pacificDay.format(new Date(row.published_at)), tags: [row.category] });

/**
 * Every public post whose window has passed, newest first, without its text: what the blog's list, feed,
 * email and social posts read. A file's slug wins over the same slug in the database, as its page does.
 * Throws when either half can't be read, so nothing mistakes a part of the list for all of it.
 */
export async function publishedPosts(env, now = Date.now()) {
  const files = await filePosts(env);
  const { results } = await env.DB.prepare(`SELECT ${LISTED} ${PUBLIC} AND p.window_ends_at <= ?1 ORDER BY p.slug`).bind(new Date(now).toISOString()).all();
  const taken = new Set(files.map((p) => p?.slug));
  const key = (p, field) => String(p?.[field] ?? "");
  return [...files, ...results.filter((r) => !taken.has(r.slug)).map(shown)].sort((a, b) =>
    key(b, "date").localeCompare(key(a, "date")) || key(b, "published_at").localeCompare(key(a, "published_at")));
}

/** One public post from the database with its text, in its window or past it, or null. */
export async function publishedPost(env, slug) {
  const row = await env.DB.prepare(`SELECT ${LISTED}, r.body ${PUBLIC} AND p.slug = ?1`).bind(slug).first();
  return row && shown(row);
}

// A slug names a post forever: one that a file has, or that was ever emailed, can't name another.
async function checkSlug(env, slug) {
  if (typeof slug !== "string" || slug.length > MAX.slug || !SLUG_RE.test(slug)) refuse("bad_slug", `The address must be lowercase letters, digits and single hyphens, up to ${MAX.slug} characters.`);
  if ((await filePosts(env)).some((p) => p?.slug === slug) || await env.DB.prepare("SELECT 1 FROM blog_posts WHERE slug = ?1").bind(slug).first()) refuse("slug_taken", "Another post already has this address.");
}

// Text the pages, the feed or an email subject couldn't carry: control characters, broken UTF-16.
const UNPRINTABLE = /[\0-\x08\x0b\x0c\x0e-\x1f\x7f\ufffe\uffff]/;

function text(fields, name) {
  const value = typeof fields[name] === "string" ? fields[name].replace(/\r\n?/g, "\n").trim() : "";
  if (!value) refuse("missing", `Fill in the ${name.replace("_", " ")}.`);
  if (value.length > MAX[name]) refuse("too_long", `The ${name.replace("_", " ")} can have at most ${MAX[name]} characters.`);
  if (UNPRINTABLE.test(value) || !value.isWellFormed() || (name !== "body" && /[\t\n]/.test(value))) refuse("bad_text", `The ${name.replace("_", " ")} has a character that can't be shown.`);
  return value;
}

function checkBody(body) {
  try { markdown(body); } catch (err) { refuse("bad_markdown", err.message); }
}

const NO_PICTURE = { image: null, image_alt: null, image_width: null, image_height: null, card: null };

// The picture at the top: a WebP already on the site. A JPEG beside it with the same name is its link
// card, 1200x630 (tools/blog.mjs); without one, links to the post show the site's own card.
async function picture(env, fields) {
  if (!fields.image) return NO_PICTURE;
  const { image } = fields;
  if (typeof image !== "string" || !/^\/[a-zA-Z0-9/_-]+\.webp$/.test(image) || image.startsWith("//")) refuse("bad_image", "The picture must be a WebP already on yoke.is, by its path, such as /changelog-art/name.webp.");
  const image_alt = text(fields, "image_alt");
  const res = await asset(env, image);
  if (!res.ok) refuse("bad_image", `There is no picture at ${image}.`);
  let size;
  try { size = webpDimensions(new Uint8Array(await res.arrayBuffer()), image); } catch (err) { refuse("bad_image", err.message); }
  const jpeg = image.replace(/\.webp$/, ".jpg");
  const card = (await asset(env, jpeg)).ok ? jpeg : null;
  return { image, image_alt, image_width: size.width, image_height: size.height, card };
}

async function checkFields(env, fields) {
  const oneOf = (name, allowed) => (allowed.includes(fields[name]) ? fields[name] : refuse("bad_choice", `The ${name} must be one of: ${allowed.join(", ")}.`));
  if (!Number.isSafeInteger(fields.author_github_id) || fields.author_github_id <= 0) refuse("missing", "Choose an author.");
  const row = {
    type: oneOf("type", TYPES), format: oneOf("format", FORMATS), category: oneOf("category", CATEGORIES),
    title: text(fields, "title"), description: text(fields, "description"), body: text(fields, "body"),
    author_github_id: fields.author_github_id, author: text(fields, "author"), role: text(fields, "role"),
  };
  checkBody(row.body);
  return { ...row, ...await picture(env, fields) };
}

// Adds revision `number` when the post still has `slug` and its newest revision is `number - 1`.
function insertRevision(env, id, slug, number, row, by, at) {
  const values = { post_id: id, number, ...row, by_github_id: by.githubId ?? null, by_agent_token: by.agentToken ?? null, created_at: at };
  const names = Object.keys(values);
  return env.DB.prepare(`INSERT INTO post_revisions (${names.join(", ")}) SELECT ${names.map((_, i) => `?${i + 1}`).join(", ")} ` +
    `WHERE EXISTS (SELECT 1 FROM posts WHERE id = ?1 AND slug = ?${names.length + 1}) AND (SELECT coalesce(max(number), 0) FROM post_revisions WHERE post_id = ?1) = ?2 - 1`)
    .bind(...Object.values(values), slug);
}

const slugClash = (err) => { if (/UNIQUE constraint failed: posts\.slug/.test(String(err?.message))) refuse("slug_taken", "Another post already has this address."); throw err; };

/** A new draft. `by` is { githubId } for a person or { agentToken } for an agent's token. */
export async function createPost(env, fields, by, now = Date.now()) {
  await checkSlug(env, fields.slug);
  const row = await checkFields(env, fields);
  const id = crypto.randomUUID(), at = new Date(now).toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO posts (id, slug, created_at) VALUES (?1, ?2, ?3)").bind(id, fields.slug, at),
    insertRevision(env, id, fields.slug, 1, row, by, at),
  ]).catch(slugClash);
  return { id, revision: 1 };
}

const GONE = () => refuse("not_found", "This post doesn't exist.");
const STALE = () => refuse("stale", "Someone saved a newer version of this post. Reload it first.");

/** Saves a new revision made from revision `base`. Readers see it only once it is published. */
export async function saveRevision(env, { id, base, fields, by }, now = Date.now()) {
  if (!Number.isSafeInteger(base) || base < 1) STALE();
  const post = await env.DB.prepare("SELECT slug, first_published_at FROM posts WHERE id = ?1").bind(id).first();
  if (!post) GONE();
  const slug = fields.slug ?? post.slug;
  if (slug !== post.slug) {
    if (post.first_published_at) refuse("slug_frozen", "A published post keeps its address.");
    await checkSlug(env, slug);
  }
  const row = await checkFields(env, fields);
  const [, saved] = await env.DB.batch([
    // The slug moves only with the revision it was saved in, so a publish can't freeze one nobody saw.
    env.DB.prepare("UPDATE posts SET slug = ?2 WHERE id = ?1 AND slug <> ?2 AND first_published_at IS NULL AND (SELECT max(number) FROM post_revisions WHERE post_id = ?1) = ?3").bind(id, slug, base),
    insertRevision(env, id, slug, base + 1, row, by, new Date(now).toISOString()),
  ]).catch(slugClash);
  if (!saved.meta.changes) STALE();
  return { id, revision: base + 1 };
}

/**
 * Makes `revision` the public one, if it is still the newest. A post that isn't public gets today's date
 * and a new window; one that is keeps both. `githubId` is the person who pressed Publish.
 */
export async function publishPost(env, { id, revision, githubId }, now = Date.now()) {
  if (!Number.isSafeInteger(githubId) || githubId <= 0) refuse("person_required", "Only a person can publish.");
  if (!Number.isSafeInteger(revision)) STALE();
  const post = await env.DB.prepare("SELECT p.slug, p.first_published_at, r.body FROM posts p LEFT JOIN post_revisions r ON r.post_id = p.id AND r.number = ?2 WHERE p.id = ?1").bind(id, revision).first();
  if (!post) GONE();
  if (post.body === null) STALE();
  checkBody(post.body);
  if (!post.first_published_at) await checkSlug(env, post.slug);
  const done = await env.DB.prepare(
    "UPDATE posts SET published_revision = ?2, status = 'published', first_published_at = coalesce(first_published_at, ?3), " +
    "published_at = CASE status WHEN 'published' THEN published_at ELSE ?3 END, window_ends_at = CASE status WHEN 'published' THEN window_ends_at ELSE ?4 END, " +
    "status_by_github_id = ?5, status_at = ?3 WHERE id = ?1 AND (SELECT max(number) FROM post_revisions WHERE post_id = ?1) = ?2 RETURNING slug, published_at, window_ends_at",
  ).bind(id, revision, new Date(now).toISOString(), new Date(now + WINDOW_MS).toISOString(), githubId).first();
  return done ?? STALE();
}

/** Takes a public post off the site. What was already emailed or posted stays sent. */
export async function unpublishPost(env, { id, githubId }, now = Date.now()) {
  if (!Number.isSafeInteger(githubId) || githubId <= 0) refuse("person_required", "Only a person can unpublish.");
  const done = await env.DB.prepare("UPDATE posts SET status = 'unpublished', status_by_github_id = ?2, status_at = ?3 WHERE id = ?1 AND status = 'published' RETURNING slug").bind(id, githubId, new Date(now).toISOString()).first();
  return done ?? refuse("not_published", "This post isn't published.");
}
