// Yoke's releases, for the changelog's milestone markers: read from the yoke-is/yoke releases Atom feed. The
// feed is a public page, not the REST API, so GitHub's per-IP API limit on Cloudflare's shared IPs doesn't
// apply. Drafts never appear in it; prerelease tags (with a "-") are skipped. Pages read one stored copy in
// D1 (releases_cache). A copy older than 2 minutes is served as-is and refreshed in the background by a
// single request, so a new release appears without a redeploy. The feed's <updated> is a release's last
// edit, so each release's published_at is looked up once from the REST API and kept.

import { githubError } from "./github.js";

const RELEASES_FEED = "https://github.com/yoke-is/yoke/releases.atom";
const REFRESH_MS = 2 * 60 * 1000;
const RELEASE_API = "https://api.github.com/repos/yoke-is/yoke/releases/tags/";
const PUBLISHED_LOOKUPS = 5;   // per refresh, so a cold store stays well under the API's per-IP limit
const LOOKUP_RETRY_MS = 60 * 60 * 1000;   // a release whose lookup failed waits this long before another try
const LOOKUP_TIMEOUT_MS = 5000;

const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|#39);/gi, (_, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()]);

// Feed entries: the tag is the last part of the entry id; titles are XML-escaped.
async function fetchReleases() {
  const res = await fetch(RELEASES_FEED, { headers: { accept: "application/atom+xml", "user-agent": "yoke.is-changelog" } });
  if (!res.ok) throw new Error(`GitHub releases feed: HTTP ${res.status}`);
  const field = (entry, name) => (entry.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)) || [])[1] || "";
  return [...(await res.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    tag: decode(field(e, "id")).split("/").pop(),
    name: decode(field(e, "title")),
    date: field(e, "updated"),
  })).filter((r) => r.tag && !r.tag.includes("-") && !Number.isNaN(Date.parse(r.date)));
}

// Merges the feed into the stored list by tag (the feed holds only recent releases, so older ones are kept)
// and stores the result. A failed fetch throws and leaves the last good copy.
export async function refreshReleases(env, stored = []) {
  const byTag = new Map(stored.map((r) => [r.tag, r]));
  for (const r of await fetchReleases()) {
    const { published, lookupFailedAt } = byTag.get(r.tag) || {};
    byTag.set(r.tag, { ...r, ...(published && { published }), ...(lookupFailedAt && { lookupFailedAt }) });
  }
  await lookUpPublished([...byTag.values()]);
  const list = [...byTag.values()].sort((a, b) => shownDate(b).localeCompare(shownDate(a)));
  await env.DB.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, ?, ?) " +
    "ON CONFLICT(id) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at")
    .bind(JSON.stringify(list), new Date().toISOString()).run();
  console.log(`changelog refresh: stored ${list.length} releases from the Atom feed`);
  return list;
}

// Release dates sent by yoke-is/yoke's changelog-sync workflow (POST /api/changelog/releases), which reads
// them with its own GitHub token, so they don't depend on the lookup above getting through. A date fills in
// published_at and clears a failed lookup's mark; a tag not stored yet is added, so a new release shows
// before the next feed refresh (which keeps the date). The write applies only if the row (list and
// fetched_at) is still what was read, and is redone on a miss, so neither a concurrent post nor a refresh's
// claim on fetched_at is lost. A feed refresh that read the row before
// this write can still store over it; the workflow sends every date on each run, which restores them.
// Returns how many releases changed.
export async function setPublished(env, items, attempts = 3) {
  const row = await env.DB.prepare("SELECT json, fetched_at FROM releases_cache WHERE id = 1").first();
  // A row from before the Atom feed is rebuilt from the feed anyway (loadReleases), so it counts as none.
  const legacy = row?.json.includes('"body":');
  const byTag = new Map((row && !legacy ? JSON.parse(row.json) : []).map((r) => [r.tag, r]));
  let changed = 0;
  for (const { tag, published } of items) {
    const r = byTag.get(tag);
    if (r?.published === published && !r.lookupFailedAt) continue;
    if (r) { r.published = published; delete r.lookupFailedAt; } else byTag.set(tag, { tag, name: tag, date: published, published });
    changed++;
  }
  if (!changed) return 0;
  const json = JSON.stringify([...byTag.values()].sort((a, b) => shownDate(b).localeCompare(shownDate(a))));
  // A row from the feed keeps its fetched_at, so the refresh schedule (and its claim) is unchanged; a new or
  // legacy one is stored as stale, so the next page view merges the feed in.
  const fetchedAt = row && !legacy ? row.fetched_at : new Date(0).toISOString();
  const { meta } = row
    ? await env.DB.prepare("UPDATE releases_cache SET json = ?, fetched_at = ? WHERE id = 1 AND json = ? AND fetched_at = ?")
      .bind(json, fetchedAt, row.json, row.fetched_at).run()
    : await env.DB.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, ?, ?) ON CONFLICT(id) DO NOTHING").bind(json, fetchedAt).run();
  if (meta.changes === 1) return changed;
  if (attempts > 1) return setPublished(env, items, attempts - 1);
  throw new Error("releases_cache kept changing under the write");
}

// A release's date on the page: when it was published, or its last edit until that has been looked up.
export const shownDate = (r) => r.published || r.date;

// Fills in published_at for releases that lack it: the newest few per refresh, looked up at once, each
// bounded by a timeout. Any failure (a rate limit, a 404, a timeout) leaves the release on its feed date
// and marks it, so it waits an hour rather than spending a call on every refresh.
async function lookUpPublished(list, now = Date.now()) {
  // No mark, one that can't be read, or one in the future (clock skew) means due now.
  const failedAt = (r) => { const t = Date.parse(r.lookupFailedAt); return Number.isNaN(t) || t > now ? -Infinity : t; };
  const due = list.filter((r) => !r.published && now - failedAt(r) >= LOOKUP_RETRY_MS)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, PUBLISHED_LOOKUPS);
  await Promise.all(due.map(async (r) => {
    try {
      const res = await fetch(RELEASE_API + encodeURIComponent(r.tag), {
        headers: { accept: "application/vnd.github+json", "user-agent": "yoke.is-changelog" }, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      });
      if (!res.ok) throw await githubError("GitHub release", res);
      const { published_at: published } = await res.json();
      if (typeof published !== "string" || Number.isNaN(Date.parse(published))) throw new Error("no published_at");
      r.published = published;
      delete r.lookupFailedAt;
    } catch (err) {
      r.lookupFailedAt = new Date(now).toISOString();
      console.error(`changelog: published_at for ${r.tag}:`, err.message);
    }
  }));
}

// Claims the refresh by moving the timestamp only if no other request has, then fetches. A failed fetch
// keeps the last good list, and the claimed timestamp spaces out the next attempt.
async function refreshIfStale(env, row) {
  const claim = await env.DB.prepare("UPDATE releases_cache SET fetched_at = ? WHERE id = 1 AND fetched_at = ?")
    .bind(new Date().toISOString(), row.fetched_at).run();
  if (claim.meta.changes === 1) await refreshReleases(env, JSON.parse(row.json));
}

// The stored copy, or a live fetch if the store is empty or still holds Markdown from before the Atom feed.
export async function loadReleases(env, ctx) {
  try {
    const row = await env.DB.prepare("SELECT json, fetched_at FROM releases_cache WHERE id = 1").first();
    if (!row || row.json.includes('"body":')) return await refreshReleases(env);
    if (Date.now() - Date.parse(row.fetched_at) > REFRESH_MS) {
      ctx.waitUntil(refreshIfStale(env, row).catch((err) => console.error("changelog refresh:", err.message)));
    }
    return JSON.parse(row.json);
  } catch (err) {
    console.error("changelog:", err.message);
    return null;
  }
}
