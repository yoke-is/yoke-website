// yoke.is/changelog and /changelog/rss.xml: a timeline of everything that ships to Yoke, modeled on
// a classic product changelog. Each entry is one user-facing change on
// yoke-is/yoke's main, written in plain language by that repo's changelog-sync workflow and posted here
// (POST /api/changelog/entries). The page shows stat boxes, contributor, type and area filters, and a timeline of
// expandable entries, with each release (src/releases.js) as a milestone where it was published.

import { CATEGORIES, CATEGORY_ABOUT, CATEGORY_LABEL, CHANGE_TYPES, TYPE_LABEL } from "./changelog-taxonomy.js";
import { pictureFor } from "./changelog-pictures.js";
import { loadReleaseVisuals, picturedItems } from "./release-visuals.js";
import { releaseItemOf } from "./release-changes.js";
import { loadReleases, setPublished, shownDate } from "./releases.js";
import { storeDownloads } from "./downloads.js";
import { isAdmin } from "./tickets.js";
import { SITE_NAV } from "./site-nav.js";
import { nameOf, staleCredits, storeCredits, withContributors } from "./changelog-credits.js";

const SITE = "https://yoke.is";
const RELEASES_PAGE = "https://github.com/yoke-is/yoke/releases";
const PERIOD_DAYS = { day: 1, week: 7, month: 30, year: 365 };
const MAX_INGEST = 100;   // entries plus skips in one POST
const RSS_ITEMS = 100;
// Changes on one page of /changelog: at about 1.4 KB each, a page stays near 75 KB on a phone.
export const PAGE_SIZE = 50;
const LOOKUP_CHUNK = 50;  // D1 binds at most 100 parameters to one statement
// Worker responses don't get public/_headers, so these pages send the site's policy themselves.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const fmt = (iso, opts) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", ...opts });
export const fmtDate = (iso) => fmt(iso, { month: "short", day: "numeric", year: "numeric" });
const fmtTime = (iso) => fmt(iso, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });

// FF's slug: the short sha, then the title. `shaLength` grows only when two commits would share a slug.
export function slugFor(sha, title, shaLength = 7) {
  const words = String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
  return words ? `${sha.slice(0, shaLength)}-${words}` : sha.slice(0, shaLength);
}

// ---- Ingest (the changelog-sync workflow) ----------------------------------------------------------------

const SHA_RE = /^[0-9a-f]{40}$/;
const isSha = (v) => typeof v === "string" && SHA_RE.test(v);
// How a refused item is named back to the caller: its sha as text, or its place in the post.
const named = (v, place) => (typeof v === "string" && v.trim() ? v.slice(0, 80) : place);
const str = (v, max) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

// One posted entry, checked and normalized, or null. Unknown areas are dropped; an unknown type is refused.
export function validEntry(e) {
  if (!e || typeof e !== "object" || !isSha(e.sha)) return null;
  const title = str(e.title, 200), summary = str(e.summary, 1000);
  const shippedAt = typeof e.shippedAt === "string" && !Number.isNaN(Date.parse(e.shippedAt)) ? new Date(e.shippedAt).toISOString() : null;
  if (!title || !summary || !shippedAt || !TYPE_LABEL[e.changeType]) return null;
  const bullets = (Array.isArray(e.bullets) ? e.bullets : []).map((b) => str(b, 300)).filter(Boolean).slice(0, 4);
  const categories = [...new Set((Array.isArray(e.categories) ? e.categories : []).filter((c) => CATEGORY_LABEL[c]))].slice(0, 3);
  const pr = Number.isInteger(e.pr) && e.pr > 0 ? e.pr : null;
  return { sha: e.sha, slug: slugFor(e.sha, title), pr, shippedAt, title, summary, bullets, changeType: e.changeType, categories };
}

async function write(env, good, skips, backfill) {
  // A slug already used by another commit (same short sha and title) takes the full sha instead.
  const taken = new Map();
  for (let i = 0; i < good.length; i += LOOKUP_CHUNK) {
    const part = good.slice(i, i + LOOKUP_CHUNK);
    const { results } = await env.DB.prepare(`SELECT slug, sha FROM changelog_entries WHERE slug IN (${part.map(() => "?").join(",")})`)
      .bind(...part.map((e) => e.slug)).all();
    for (const r of results) taken.set(r.slug, r.sha);
  }
  for (const e of good) {
    // The full sha makes the slug unique: no other commit has it.
    if (taken.has(e.slug) && taken.get(e.slug) !== e.sha) e.slug = slugFor(e.sha, e.title, 40);
    taken.set(e.slug, e.sha);
  }
  const now = new Date().toISOString();
  const notified = backfill ? now : null;   // history is never emailed
  const stmts = [
    ...good.map((e) => env.DB.prepare(
      "INSERT INTO changelog_entries (sha, slug, pr, shipped_at, title, summary, bullets, change_type, categories, created_at, notified_at) " +
      "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) ON CONFLICT(sha) DO NOTHING",
    ).bind(e.sha, e.slug, e.pr, e.shippedAt, e.title, e.summary, JSON.stringify(e.bullets), e.changeType, JSON.stringify(e.categories), now, notified)),
    ...skips.map((s) => env.DB.prepare("INSERT INTO changelog_skipped (sha, reason, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(sha) DO NOTHING")
      .bind(s.sha, s.reason, now)),
  ];
  return stmts.length ? env.DB.batch(stmts) : [];
}

async function ingest(request, env) {
  let body;
  try { body = await request.json(); } catch { return json(400, { ok: false, error: "bad_json" }); }
  const entries = Array.isArray(body?.entries) ? body.entries : [];
  const skipped = Array.isArray(body?.skipped) ? body.skipped : [];
  if (entries.length + skipped.length > MAX_INGEST) return json(413, { ok: false, error: "too_many" });
  const valid = entries.map(validEntry);
  const bad = [
    ...valid.map((v, i) => (v ? null : named(entries[i]?.sha, `entries[${i}]`))),
    ...skipped.map((s, i) => (isSha(s?.sha) ? null : named(s?.sha, `skipped[${i}]`))),
  ].filter((x) => x !== null);
  const skips = skipped.filter((s) => isSha(s?.sha)).map((s) => ({ sha: s.sha, reason: str(s.reason, 200) || "not user-facing" }));
  const good = valid.filter(Boolean);
  let results;
  try {
    results = await write(env, good, skips, body?.backfill === true);
  } catch (err) {
    console.error("changelog ingest:", err.message);
    return json(500, { ok: false, error: "store_failed" });
  }
  const changed = results.map((r) => r.meta.changes);
  const inserted = changed.slice(0, good.length).reduce((a, b) => a + b, 0);
  const skippedIn = changed.slice(good.length).reduce((a, b) => a + b, 0);
  return json(bad.length ? 422 : 200, { ok: bad.length === 0, inserted, skipped: skippedIn, rejected: bad });
}

// Release dates from the workflow: { releases: [{ tag, published }] }, published as GitHub gives it.
const RELEASE_TAG = /^v\d+(\.\d+)*$/;
const ISO_SECONDS = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
async function releaseDates(request, env) {
  let body;
  try { body = await request.json(); } catch { return json(400, { ok: false, error: "bad_json" }); }
  const items = body?.releases;
  if (!Array.isArray(items) || items.length > MAX_INGEST) return json(400, { ok: false, error: "bad_request" });
  // A real instant only: Date.parse rolls 2026-02-31 over to March, so the date must survive a round trip.
  const realDate = (p) => typeof p === "string" && ISO_SECONDS.test(p) && !Number.isNaN(Date.parse(p)) && new Date(p).toISOString() === p.replace("Z", ".000Z");
  const bad = items.filter((r) => typeof r?.tag !== "string" || !RELEASE_TAG.test(r.tag) || !realDate(r.published));
  if (bad.length) return json(422, { ok: false, error: "invalid", rejected: bad.slice(0, 10) });
  if (new Set(items.map((r) => r.tag)).size !== items.length) return json(422, { ok: false, error: "duplicate_tag" });
  try {
    return json(200, { ok: true, updated: await setPublished(env, items.map(({ tag, published }) => ({ tag, published }))) });
  } catch (err) {
    console.error("changelog release dates:", err.message);
    return json(500, { ok: false, error: "store_failed" });
  }
}

// Download counts from the workflow, newest release first: { releases: [{ tag, assets: [{ name, download_count }] }] }.
// The post replaces the stored set, so an empty or partly invalid one is refused rather than stored.
const MAX_ASSETS = 100;   // per release; Yoke ships a handful
async function releaseDownloadCounts(request, env) {
  let body;
  try { body = await request.json(); } catch { return json(400, { ok: false, error: "bad_json" }); }
  const items = body?.releases;
  if (!Array.isArray(items) || !items.length || items.length > MAX_INGEST) return json(400, { ok: false, error: "bad_request" });
  const goodAsset = (a) => typeof a?.name === "string" && a.name.length <= 200 && Number.isSafeInteger(a.download_count) && a.download_count >= 0;
  const bad = items.filter((r) => typeof r?.tag !== "string" || !r.tag || r.tag.length > 100
    || !Array.isArray(r.assets) || r.assets.length > MAX_ASSETS || !r.assets.every(goodAsset));
  if (bad.length) return json(422, { ok: false, error: "invalid", rejected: bad.slice(0, 10).map((r) => r?.tag ?? null) });
  if (new Set(items.map((r) => r.tag)).size !== items.length) return json(422, { ok: false, error: "duplicate_tag" });
  try {
    return json(200, { ok: true, stored: await storeDownloads(env, items) });
  } catch (err) {
    console.error("changelog release downloads:", err.message);
    return json(500, { ok: false, error: "store_failed" });
  }
}

// Every commit already handled, as an entry or a skip, so the workflow never sends one to the model twice.
async function handledShas(env) {
  const { results } = await env.DB.prepare("SELECT sha FROM changelog_entries UNION SELECT sha FROM changelog_skipped ORDER BY sha").all();
  return results.map((r) => r.sha);
}

async function known(env) {
  return json(200, { ok: true, shas: await handledShas(env) });
}

// The same list in public, for the release gate: commit shas of a public repo, without skip reasons.
export async function handleHandled(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  let shas;
  try {
    shas = await handledShas(env);
  } catch (err) {
    console.error("changelog handled:", err.message);
    return json(503, { ok: false, error: "unavailable" });
  }
  return new Response(JSON.stringify({ shas }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" },
  });
}

export async function handleChangelogApi(request, env, url) {
  if (!env.CHANGELOG_TOKEN) return json(503, { ok: false, error: "unavailable" });
  if (!isAdmin(request, env, "CHANGELOG_TOKEN")) return json(401, { ok: false, error: "unauthorized" });
  if (url.pathname === "/api/changelog/entries" && request.method === "POST") return ingest(request, env);
  if (url.pathname === "/api/changelog/known" && request.method === "GET") return known(env);
  if (url.pathname === "/api/changelog/releases" && request.method === "POST") return releaseDates(request, env);
  if (url.pathname === "/api/changelog/downloads" && request.method === "POST") return releaseDownloadCounts(request, env);
  if (url.pathname === "/api/changelog/credits" && request.method === "GET") return staleCredits(env, url);
  if (url.pathname === "/api/changelog/credits" && request.method === "POST") return storeCredits(request, env);
  return json(404, { ok: false, error: "not_found" });
}

// ---- Page and RSS ----------------------------------------------------------------------------------------

export async function loadEntries(env) {
  const { results } = await env.DB.prepare(
    "SELECT sha, slug, pr, shipped_at, title, summary, bullets, change_type, categories FROM changelog_entries ORDER BY shipped_at DESC, sha",
  ).all();
  return results.map((r) => ({
    sha: r.sha, slug: r.slug, pr: r.pr, shippedAt: r.shipped_at, title: r.title, summary: r.summary,
    bullets: JSON.parse(r.bullets), changeType: r.change_type, categories: JSON.parse(r.categories),
  }));
}

// Total stays all-time; velocity uses rolling windows measured at the page render.
export function stats(entries, now = Date.now(), period = "month") {
  if (!Object.hasOwn(PERIOD_DAYS, period)) throw new Error("Unknown statistics period");
  const within = (e) => {
    const age = now - Date.parse(e.shippedAt);
    return age >= 0 && age <= PERIOD_DAYS[period] * 86_400_000;
  };
  const count = (t) => entries.filter((e) => e.changeType === t && within(e)).length;
  return { total: entries.length, feature: count("feature"), enhancement: count("enhancement"), bug_fix: count("bug_fix") };
}

const PAGE_CARD = { title: "Changelog · Yoke", description: "Everything we ship to Yoke, and why.", url: `${SITE}/changelog` };
const CARD_IMAGE = { src: `${SITE}/og.png`, width: 1200, height: 630, alt: "The Yoke logo: five strands merging into one amber bar above the word yoke." };

// What a shared link shows on X and LinkedIn: the page's own card, or one entry's when the link names
// it (?item=<slug>, the link the X posts and RSS items use).
export function cardFor(entries, item) {
  const e = item ? entries.find((x) => x.slug === item) : null;
  return e ? { title: `${e.title} · Yoke changelog`, description: e.summary, url: `${SITE}/changelog?item=${encodeURIComponent(e.slug)}` } : PAGE_CARD;
}

function page(content, card = PAGE_CARD) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(card.title)}</title>
  <meta name="description" content="${esc(card.description)}">
  <link rel="canonical" href="${SITE}/changelog">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Yoke">
  <meta property="og:url" content="${esc(card.url)}">
  <meta property="og:title" content="${esc(card.title)}">
  <meta property="og:description" content="${esc(card.description)}">
  <meta property="og:image" content="${CARD_IMAGE.src}">
  <meta property="og:image:width" content="${CARD_IMAGE.width}">
  <meta property="og:image:height" content="${CARD_IMAGE.height}">
  <meta property="og:image:alt" content="${esc(CARD_IMAGE.alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@yoke_software">
  <meta name="twitter:title" content="${esc(card.title)}">
  <meta name="twitter:description" content="${esc(card.description)}">
  <meta name="twitter:image" content="${CARD_IMAGE.src}">
  <meta name="twitter:image:alt" content="${esc(CARD_IMAGE.alt)}">
  <link rel="alternate" type="application/rss+xml" href="/changelog/rss.xml" title="Yoke changelog">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  <script src="/account-nav.js" defer></script>
  <script type="module" src="/heading-links.mjs"></script>
  <script src="/analytics.js" defer></script>
  <script src="/changelog.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
    ${SITE_NAV}
  </header>
  <main id="main" class="wrap changelog">
    <div class="changelog-head">
      <h1><span class="accent">Change</span>log</h1>
      <div class="cl-follow">
        <form class="cl-subscribe" method="post" action="/api/changelog/subscribe">
          <label for="cl-email" class="visually-hidden">Email for changelog updates</label>
          <div class="cl-subscribe-row"><input id="cl-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"><button type="submit" class="cl-button">Subscribe</button></div>
          <p class="cl-subscribe-status visually-hidden" role="status" aria-live="polite"></p>
        </form>
        <a href="/changelog/rss.xml">RSS feed</a>
      </div>
    </div>
${content}
  </main>
  <footer class="site-footer wrap">
    <img src="/logo.svg" alt="Yoke" width="70" height="40">
    <p><a href="/changelog">Changelog</a> · Crafted with ❤️ by <a href="/contributors">these contributors</a> · <a class="footer-x" href="https://x.com/yoke_software" aria-label="Yoke on X (@yoke_software)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg></a></p>
  </footer>
</body>
</html>
`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8", "content-security-policy": CSP, "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin", "cache-control": "public, max-age=60, no-transform",
    },
  });
}

const statBox = (label, value, type, counts) => {
  const cycle = counts ? ` data-period-label="${esc(label)}" data-counts="${esc(JSON.stringify(counts))}"` : "";
  const shown = counts ? `${label} in the past day` : label;
  return `<button type="button" class="cl-stat" data-only-type="${type}"${cycle} aria-pressed="${type === ""}"><span class="cl-stat-label">${shown}</span><span class="cl-stat-n">${value.toLocaleString("en-US")}</span></button>`;
};

// The large picture above an entry's title or a release's item. It links to the full-size image;
// public/changelog.js opens it in a dialog instead.
function pictureHtml(p) {
  if (!p) return "";
  const feature = p.feature ? ` data-feature="${esc(p.feature)}"` : "";
  return `<a class="cl-shot" href="${esc(p.src)}"${feature} aria-label="Show larger: ${esc(p.alt)}"><img src="${esc(p.src)}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" loading="lazy" decoding="async"></a>`;
}

const areaTip = (c) => `${CATEGORY_ABOUT[c]}. Click to see only these changes.`;

// The icon heading-links.mjs draws beside a heading.
const CHAIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/></svg>';

// A change's title, which folds its words, and the link to it.
function wordsHtml(e, open) {
  const bullets = e.bullets.length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : "";
  return `<details${open ? " open" : ""}>
          <summary aria-label="${esc(e.title)}">${esc(e.title)}<span class="section-copy-at">&#8288;<a class="section-copy" href="/changelog?item=${esc(encodeURIComponent(e.slug))}" title="Copy link to this change" aria-label="Copy link to ${esc(e.title)}">${CHAIN}</a></span></summary><span class="section-copy-status" role="status"></span>
          <div class="cl-body"><p>${esc(e.summary)}</p>${bullets}</div>
        </details>`;
}

// A change inside the release item that tells of the same feature.
const partHtml = (e) => `<div class="cl-part" id="${esc(e.slug)}">${wordsHtml(e, false)}</div>`;

function entryHtml(e) {
  const slug = esc(e.slug);
  const badges = [
    `<button type="button" class="cl-type cl-${esc(e.changeType)}" data-type="${esc(e.changeType)}" title="Click to see only these changes">${esc(TYPE_LABEL[e.changeType] ?? e.changeType)}</button>`,
    ...(e.categories.length ? [`<span class="cl-in">in</span>`] : []),
    ...e.categories.map((c) => `<button type="button" class="cl-cat" data-cat="${esc(c)}" title="${esc(areaTip(c))}">${esc(CATEGORY_LABEL[c])}</button>`),
  ].join("");
  const picture = pictureHtml(pictureFor(e));
  return `      <li class="cl-entry" id="${slug}" data-type="${esc(e.changeType)}" data-cats="${esc(e.categories.join(" "))}">
        <div class="cl-when"><time datetime="${esc(e.shippedAt)}">${fmtDate(e.shippedAt)}</time> <span>${fmtTime(e.shippedAt)}</span></div>
        <div class="cl-badges">${badges}</div>${picture ? `\n        ${picture}` : ""}
        ${wordsHtml(e, true)}
      </li>`;
}

// `items`: what the release's own notes picture (picturedItems), each under its picture, with the changes
// `inside` it.
function milestoneHtml(r, items = [], inside = new Map()) {
  const when = shownDate(r), id = esc(r.tag);
  const news = items.map((i) => `<li>${pictureHtml(i.picture)}<p>${esc(i.text)}</p>${(inside.get(i.id) ?? []).map(partHtml).join("")}</li>`).join("");
  return `      <li class="cl-milestone" id="${id}">
        <div class="cl-when"><time datetime="${esc(when)}">${fmtDate(when)}</time> <span>${fmtTime(when)}</span></div>
        <p><a class="version" href="${RELEASES_PAGE}/tag/${esc(encodeURIComponent(r.tag))}">${id}</a> released</p>${news ? `\n        <ul class="cl-news">${news}</ul>` : ""}
      </li>`;
}

// The section an entry sits under, as in the app's "What's new": bug fixes under Fixes, the rest under
// their first area, or More.
const sectionOf = (e) => (e.changeType === "bug_fix" ? "fixes" : e.categories[0] || "more");
const SECTION_LABEL = { ...CATEGORY_LABEL, more: "More", fixes: "Fixes" };

// A section heading's id names the oldest change under it (board-3f2a1bc): newer changes, a release above
// it, a filter or another page can regroup the list, and the link still finds the heading that change is under.
const SECTION_ID = /^[a-z]+-([0-9a-f]{7})$/;
const sectionId = (key, entries) => `${key}-${entries.at(-1).sha.slice(0, 7)}`;
const sectionHtml = (key, id) => `      <li class="cl-section" data-section="${esc(key)}"><h2 id="${esc(id)}">${esc(SECTION_LABEL[key])}</h2></li>`;

// Entries and release milestones in one list, newest first; a release sorts above the changes it shipped.
function merged(entries, releases) {
  return [
    ...entries.map((e) => ({ at: e.shippedAt, entry: e })),
    ...releases.filter((r) => !Number.isNaN(Date.parse(shownDate(r))))
      .map((r) => ({ at: new Date(shownDate(r)).toISOString(), milestone: r, release: r.tag })),
  ].sort((a, b) => b.at.localeCompare(a.at) || Number(Boolean(b.release)) - Number(Boolean(a.release)));
}

// What a query asks the page for: types and areas (each repeatable, or comma-separated), one of `people` by
// contributor id, a page from 1, and an item (an entry's slug or a release's tag) whose page to show instead.
export function viewOf(params, people = []) {
  const many = (k, known) => [...new Set(params.getAll(k).flatMap((v) => v.split(",")).filter((v) => Object.hasOwn(known, v)))];
  const page = Number.parseInt(params.get("page") ?? "", 10);
  const contributor = people.find((p) => p.id === params.get("contributor"))?.id ?? null;
  return { types: many("type", TYPE_LABEL), cats: many("area", CATEGORY_LABEL), contributor, page: page > 0 ? page : 1, item: params.get("item") || null };
}

const isBy = (e, contributor) => !contributor || e.contributors.includes(contributor);

// As public/changelog.js filters: the chosen contributor, any chosen area, and any chosen type.
const matches = (e, { types, cats, contributor }) => isBy(e, contributor) && (!cats.length || e.categories.some((c) => cats.includes(c))) && (!types.length || types.includes(e.changeType));

// The query for a view, in a stable order; "" for the plain page.
export function queryOf({ types = [], cats = [], contributor = null, page = 1 }) {
  const q = new URLSearchParams();
  for (const t of types) q.append("type", t);
  for (const c of cats) q.append("area", c);
  if (contributor) q.set("contributor", contributor);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

// One page of the timeline: the changes matching the view's filters, PAGE_SIZE at a time, with the
// release milestones among them. A page starts right after the last change of the page before, so a
// release between two pages heads the later one, above the changes it shipped; the first page also
// holds releases newer than every change, and the last those older. An item the view names (with no
// filters) picks the page that holds it, a release's for a change shown inside one (`news`, loadNews); a
// section heading's id picks the page of the change it names, or that release's once the heading is gone.
export function pageOf(entries, releases, view, news = new Map()) {
  const shown = view.item ? entries : entries.filter((e) => matches(e, view));
  const items = merged(shown, releases);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const pageAt = (at) => Math.min(pages, Math.floor(items.slice(0, at).filter((i) => i.entry).length / PAGE_SIZE) + 1);
  const on = (page) => {
    const from = (page - 1) * PAGE_SIZE, to = page * PAGE_SIZE;
    let before = 0;
    return items.filter((i) => {
      if (!i.entry) return before >= from && (before < to || page === pages);
      before++;
      return before > from && before <= to;
    });
  };
  let page = Math.min(view.page, pages);
  if (view.item) {
    const sha = view.item.match(SECTION_ID)?.[1];
    const at = items.findIndex((i) => i.entry?.slug === view.item || i.release === view.item || (sha && i.entry?.sha.startsWith(sha)));
    if (at >= 0) page = pageAt(at);
    const home = items[at]?.entry && shownIn(items[at].entry, releases, news);
    if (home && !(sha && sections(on(page), news, insideReleases(entries, releases, news)).some((li) => li.includes(`<h2 id="${view.item}">`)))) {
      page = pageAt(items.findIndex((i) => i.release === home.tag));
    }
  }
  return { items: on(page), page, pages, matching: shown.length, view: view.item ? { types: [], cats: [], page } : { ...view, page } };
}

// Between two releases the changes are grouped into sections, each under its heading: the section with the
// newest change first, Fixes last, and the newest change first within each.
export function timeline(entries, releases) {
  return sections(merged(entries, releases));
}

// The release item a change is shown inside, when that release is on the timeline.
function homeOf(e, releases) {
  const home = releaseItemOf(e.sha);
  return home && releases.some((r) => r.tag === home.tag && !Number.isNaN(Date.parse(shownDate(r)))) ? home : null;
}

// The same, once the item has a picture to show; a change whose item has none stays an entry of its own.
function shownIn(e, releases, news) {
  const home = homeOf(e, releases);
  return home && news.get(home.tag)?.some((i) => i.id === home.id) ? home : null;
}

// The changes shown inside a release's items, by tag and then item.
function insideReleases(entries, releases, news) {
  const inside = new Map();
  for (const e of entries) {
    const home = shownIn(e, releases, news);
    if (!home) continue;
    if (!inside.has(home.tag)) inside.set(home.tag, new Map());
    const items = inside.get(home.tag);
    items.set(home.id, [...(items.get(home.id) ?? []), e]);
  }
  return inside;
}

// `news`: each release's pictured items, by tag; `inside`: insideReleases.
function sections(items, news = new Map(), inside = new Map()) {
  const moved = new Set([...inside.values()].flatMap((m) => [...m.values()].flat()));
  const out = [];
  let run = [];
  const flush = () => {
    const groups = new Map();
    for (const e of run) groups.set(sectionOf(e), [...(groups.get(sectionOf(e)) || []), e]);
    const keys = [...groups.keys()].sort((a, b) => Number(a === "fixes") - Number(b === "fixes"));
    for (const k of keys) {
      const own = groups.get(k).filter((e) => !moved.has(e));
      // The id counts the moved ones, so a link to this heading from before they moved still finds it.
      if (own.length) out.push(sectionHtml(k, sectionId(k, groups.get(k))), ...own.map(entryHtml));
    }
    run = [];
  };
  for (const i of items) {
    if (i.release) { flush(); out.push(milestoneHtml(i.milestone, news.get(i.release), inside.get(i.release))); } else run.push(i.entry);
  }
  flush();
  return out;
}

// The pictured items of each release on the page a view shows, by tag, and of any release that shows a
// change of this page inside one of its items. A filtered page has none: they aren't changes a filter can match. A release with no export, or one that can't be read, is left out.
export async function loadNews(env, entries, releases, view) {
  let news = new Map();
  const { types, cats, contributor } = pageOf(entries, releases, view).view;
  if (types.length || cats.length || contributor) return news;
  // What a named change's own page says can send the link on to its release's page, which is then read too.
  for (let pass = 0; pass < (view.item ? 2 : 1); pass++) {
    const { items } = pageOf(entries, releases, view, news);
    const tags = [...new Set(items.map((i) => i.release ?? homeOf(i.entry, releases)?.tag))].filter((tag) => tag && !news.has(tag));
    news = new Map([...news, ...await Promise.all(tags.map(async (tag) => [tag, picturedItems(await loadReleaseVisuals(env, tag))]))]);
  }
  return news;
}

// Links to the pages either side; with the script, Show older adds the next page below instead.
function pagesNav({ page, pages, view }) {
  const newer = page > 1 ? `<a class="cl-newer" href="/changelog${esc(queryOf({ ...view, page: page - 1 }))}">Newer changes</a>` : "";
  const older = page < pages ? `<a class="cl-older" href="/changelog${esc(queryOf({ ...view, page: page + 1 }))}">Show older changes</a>` : "";
  return `<nav class="cl-pages" aria-label="Changelog pages"${newer || older ? "" : " hidden"}>${newer}${older}</nav>`;
}

// The people to choose from, above the totals; nothing while no entry names anyone.
function contributorHtml(people, chosen) {
  if (!people.length) return "";
  const options = people.map((p) => `<option value="${esc(p.id)}"${p.id === chosen ? " selected" : ""}>${esc(nameOf(p))}</option>`).join("");
  return `<label class="cl-contributor">Contributor: <select autocomplete="off"><option value="">All</option>${options}</select></label>`;
}

export function renderPage(entries, releases, now = Date.now(), view = { types: [], cats: [], page: 1, item: null }, people = [], news = new Map()) {
  if (!entries.length && !releases.length) return `    <p class="changelog-error">No entries yet. Check back soon as we ship.</p>`;
  const shown = pageOf(entries, releases, view, news);
  const { contributor } = shown.view;
  const theirs = entries.filter((e) => isBy(e, contributor));
  const windows = Object.fromEntries(Object.keys(PERIOD_DAYS).map((period) => [period, stats(theirs, now, period)]));
  const s = windows.day;
  const velocityCounts = (type) => Object.fromEntries(Object.entries(windows).map(([period, values]) => [period, values[type]]));
  const counts = new Map();
  for (const e of entries) for (const c of e.categories) counts.set(c, (counts.get(c) || 0) + 1);
  const areas = CATEGORIES.filter(([c]) => counts.has(c)).sort((a, b) => counts.get(b[0]) - counts.get(a[0]))
    .map(([c, label]) => `<button type="button" class="cl-cat" data-cat="${c}" aria-pressed="false" title="${esc(areaTip(c))}">${esc(label)}</button>`).join("");
  const items = sections(shown.items, news, insideReleases(entries, releases, news));
  const types = CHANGE_TYPES.map(([t, label]) => `<button type="button" class="cl-type-filter cl-${t}" data-type="${t}" aria-pressed="false">${label}</button>`).join("");
  return `    <div class="cl-scope">${contributorHtml(people, contributor)}<div class="cl-period-controls" hidden><button type="button" data-stat-period aria-label="Past day. Show next statistics period">Past day</button><button type="button" data-stat-pause aria-label="Pause statistics cycle" aria-pressed="false">Pause</button></div></div>
    <div class="cl-stats">${statBox("Total changes", s.total, "")}${statBox("Features shipped", s.feature, "feature", velocityCounts("feature"))}${statBox("Enhancements shipped", s.enhancement, "enhancement", velocityCounts("enhancement"))}${statBox("Bugs fixed", s.bug_fix, "bug_fix", velocityCounts("bug_fix"))}</div>
    <div class="cl-filters">
      <div><span class="cl-filter-label">Kind of change</span>${types}</div>
      <div class="cl-areas"><span class="cl-filter-label">Part of Yoke</span>${areas}</div>
    </div>
    <div class="cl-active" hidden><span class="cl-filter-label">Filtering:</span><span class="cl-pills"></span><button type="button" class="cl-clear">clear all</button><span class="cl-count"></span></div>
    <ol class="timeline cl-timeline" data-matching="${shown.matching}" data-total="${entries.length}" data-page="${shown.page}" data-pages="${shown.pages}">
${items.join("\n")}
    </ol>
    ${pagesNav(shown)}
    <p class="changelog-error cl-none"${shown.matching || !entries.length ? " hidden" : ""}>No entries match these filters.</p>`;
}

export function rss(entries) {
  const items = entries.slice(0, RSS_ITEMS).map((e) => {
    const body = `<p>${esc(e.summary)}</p>` + (e.bullets.length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : "");
    return `    <item>
      <title>${esc(e.title)}</title>
      <link>${SITE}/changelog?item=${esc(encodeURIComponent(e.slug))}</link>
      <guid isPermaLink="false">yoke-${esc(e.sha)}</guid>
      <pubDate>${new Date(e.shippedAt).toUTCString()}</pubDate>
      <category>${esc(TYPE_LABEL[e.changeType] ?? e.changeType)}</category>
      <description>${esc(body)}</description>
    </item>`;
  }).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Yoke changelog</title>
    <link>${SITE}/changelog</link>
    <description>Everything we ship to Yoke, and why.</description>
    <language>en-us</language>
    <atom:link href="${SITE}/changelog/rss.xml" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=60" } });
}

export async function handleChangelog(request, url, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  let entries;
  try {
    entries = await loadEntries(env);
  } catch (err) {
    console.error("changelog entries:", err.message);
    return new Response("The changelog couldn't load just now.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (url.pathname === "/changelog/rss.xml") return rss(entries);
  let people = [];
  try {
    ({ entries, people } = await withContributors(env, entries));
  } catch (err) {
    console.error("changelog contributors:", err.message);
    // One person's link must not show everyone's changes as theirs; the plain page can do without the filter.
    if (url.searchParams.has("contributor")) return new Response("The changelog couldn't load this contributor's changes just now.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const releases = (await loadReleases(env, ctx)) ?? [];
  const view = viewOf(url.searchParams, people);
  const news = await loadNews(env, entries, releases, view);
  return page(renderPage(entries, releases, Date.now(), view, people, news), cardFor(entries, url.searchParams.get("item")));
}
