// Release download counts: yoke-is/yoke's release-downloads workflow posts them daily (read there with
// GitHub's own token) to /api/changelog/downloads, and the daily email reads them. Both import this module,
// which imports nothing, so neither has to load the other.

// The installers people download; the updater's .sig files and other assets don't count.
const countable = (a) => /\.(dmg|zip)$/i.test(a.name);
const STALE_MS = 36 * 60 * 60 * 1000;   // a daily post that is this old means the workflow has stopped sending

/** Stores the workflow's counts, replacing the last set. releases: [{ tag, assets: [{ name, download_count }] }], newest first. */
export async function storeDownloads(env, releases, now = new Date()) {
  const at = now.toISOString();
  const insert = env.DB.prepare("INSERT INTO release_downloads (tag, pos, downloads, received_at) VALUES (?, ?, ?, ?)");
  await env.DB.batch([env.DB.prepare("DELETE FROM release_downloads"), ...releases.map((r, i) =>
    insert.bind(r.tag, i, r.assets.filter(countable).reduce((n, a) => n + a.download_count, 0), at))]);
  return releases.length;
}

/** Download totals per release as the workflow last sent them (cumulative; GitHub keeps no per-day history). */
export async function releaseDownloads(env, now = new Date()) {
  const { results } = await env.DB.prepare("SELECT tag, downloads, received_at FROM release_downloads ORDER BY pos").all();
  if (!results.length) throw new Error("no download counts received yet (yoke-is/yoke's release-downloads workflow sends them daily)");
  const rows = results.map(({ tag, downloads }) => ({ tag, downloads: Number(downloads) }));
  const receivedAt = results[0].received_at;
  return { total: rows.reduce((n, r) => n + r.downloads, 0), rows, stale: now - Date.parse(receivedAt) > STALE_MS ? receivedAt : null };
}
