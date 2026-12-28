// Daily stats email: yesterday (Pacific) on yoke.is from PostHog, waitlist sign-ups from D1, and release
// download counts from GitHub. Sent by the Worker's cron trigger (wrangler.toml [triggers]) and on demand
// through POST /api/admin/digest (bearer ADMIN_TOKEN; ?dry=1 returns the email without sending it).
//
// Unique visitors are the day's ids that src/visitor.js made. Someone who comes back another day has a
// new id, so days are averaged and never added up.

import { json, sendMail } from "./worker.js";
import { releaseDownloads } from "./downloads.js";
import { DAY_ID } from "./visitor.js";

// The daily cron in wrangler.toml. It lives here, not in worker.js: every export of the Worker's main
// module must be a handler, and workerd refuses to start on a string.
export const DIGEST_CRON = "0 10 * * *";

const TZ = "America/Los_Angeles";
const DAY_MS = 86_400_000;

/** YYYY-MM-DD of the instant, in Pacific. */
export const laDate = (d) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** The reporting day (the last complete Pacific day), the day before it and the 7 days before that. Days
 * step back from today's Pacific date at noon UTC, so DST changes never repeat or skip one. */
export function reportDays(now = new Date()) {
  const today = Date.parse(`${laDate(now)}T12:00:00Z`);
  const day = (n) => new Date(today - n * DAY_MS).toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" })
    .format(new Date(today - DAY_MS));
  return { report: day(1), prev: day(2), week: [1, 2, 3, 4, 5, 6, 7].map(day), label };
}

async function hogql(env, query) {
  const res = await fetch(`https://us.posthog.com/api/projects/${env.POSTHOG_PROJECT_ID}/query/`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.POSTHOG_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
  });
  if (!res.ok) throw new Error(`PostHog query: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).results || [];
}

const LOCAL_DAY = `toDate(toTimeZone(timestamp, '${TZ}'))`;
const SITE = "properties.$host = 'yoke.is' AND timestamp > now() - INTERVAL 10 DAY";

async function posthogStats(env, days) {
  const top = (prop, extra = "") =>
    hogql(env, `SELECT ${prop} AS k, count() AS n FROM events WHERE event = '$pageview' AND ${SITE} ` +
      `AND ${LOCAL_DAY} = toDate('${days.report}') ${extra} GROUP BY k ORDER BY n DESC LIMIT 5`);
  const [series, pages, referrers, countries] = await Promise.all([
    hogql(env, `SELECT toString(${LOCAL_DAY}) AS d, countIf(event = '$pageview') AS views, ` +
      `countIf(event = '$autocapture') AS clicks FROM events WHERE ${SITE} GROUP BY d`),
    top("properties.$pathname"),
    top("properties.$referring_domain", "AND properties.$referring_domain NOT IN ('yoke.is', '$direct', '')"),
    top("properties.$geoip_country_name", "AND properties.$geoip_country_name IS NOT NULL"),
  ]);
  const byDay = new Map(series.map(([d, views, clicks]) => [d, { views: Number(views), clicks: Number(clicks) }]));
  return { byDay, pages, referrers, countries };
}

/** Unique visitors by Pacific day. Read apart from the rest, so a failure here leaves the page views. */
async function visitorStats(env) {
  const rows = await hogql(env, `SELECT toString(${LOCAL_DAY}) AS d, count(DISTINCT distinct_id) AS visitors ` +
    `FROM events WHERE event = '$pageview' AND distinct_id LIKE '${DAY_ID}%' AND ${SITE} GROUP BY d`);
  return new Map(rows.map(([d, n]) => [d, Number(n)]));
}

async function waitlistStats(env, days) {
  // created_at is ISO UTC; bucket by Pacific date in JS so the day boundaries match PostHog's.
  const since = new Date(Date.parse(`${days.week[6]}T00:00:00Z`) - DAY_MS).toISOString();
  const { results = [] } = await env.DB.prepare("SELECT created_at FROM waitlist WHERE created_at >= ?").bind(since).all();
  const byDay = new Map();
  for (const { created_at } of results) {
    const d = laDate(new Date(created_at));
    byDay.set(d, (byDay.get(d) || 0) + 1);
  }
  const total = await env.DB.prepare("SELECT count(*) AS n FROM waitlist").first("n");
  return { byDay, total: Number(total || 0) };
}

// The change since the last email that went out: snapshots are stored only after a send succeeds, one per
// report day, so a second send for the same day counts from the first one.
async function downloadsDelta(env, day, current) {
  const prev = await env.DB.prepare("SELECT total FROM download_snapshots WHERE day <= ? ORDER BY day DESC LIMIT 1").bind(day).first("total");
  return prev == null ? null : current - Number(prev);
}

const saveSnapshot = (env, day, total) =>
  env.DB.prepare("INSERT INTO download_snapshots (day, total) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET total = excluded.total")
    .bind(day, total).run();

const mean = (map, days) => days.reduce((n, d) => n + (map.get(d) ?? 0), 0) / days.length;

export function trend(curr, prev) {
  if (prev === 0) return curr > 0 ? "new" : "-";
  const pct = Math.round(((curr - prev) / prev) * 100);
  return pct === 0 ? "flat" : `${pct > 0 ? "+" : ""}${pct}%`;
}

const pad = (s, n) => String(s).padEnd(n);
const list = (rows) => rows.length ? rows.map(([k, n]) => `  ${pad(n, 6)} ${k}`).join("\n") : "  (none)";

/** Plain-text email from the gathered numbers. Pure, so it's tested without the network. */
export function render(days, ph, wl, dl, sendNote = "", posthogProject = "") {
  const views = (d) => ph?.byDay.get(d)?.views ?? 0;
  const clicks = (d) => ph?.byDay.get(d)?.clicks ?? 0;
  const views7 = ph ? mean(new Map([...ph.byDay].map(([d, v]) => [d, v.views])), days.week) : 0;
  const signups = (d) => wl?.byDay.get(d) ?? 0;
  const line = (label, curr, prev, avg) =>
    `  ${pad(label, 18)} ${pad(curr, 7)} vs ${pad(prev, 6)} (${pad(trend(curr, prev), 6)})  7-day avg ${avg.toFixed(1)}`;

  const out = [`Yoke daily stats for ${days.label} (Pacific)`, ""];
  if (ph) {
    out.push("yoke.is (PostHog)",
      ph.visitors ? line("Unique visitors", ph.visitors.get(days.report) ?? 0, ph.visitors.get(days.prev) ?? 0, mean(ph.visitors, days.week))
        : "  Unique visitors: unavailable (see the Worker log).",
      line("Page views", views(days.report), views(days.prev), views7),
      line("Clicks", clicks(days.report), clicks(days.prev), mean(new Map([...ph.byDay].map(([d, v]) => [d, v.clicks])), days.week)),
      "", "Top pages", list(ph.pages), "", "Top referrers", list(ph.referrers), "", "Top countries", list(ph.countries), "");
  } else out.push("yoke.is: PostHog numbers unavailable (see the Worker log).", "");
  if (wl) {
    out.push("Waitlist", line("Sign-ups", signups(days.report), signups(days.prev), mean(wl.byDay, days.week)), `  Total on the list: ${wl.total}`, "");
  } else out.push("Waitlist: unavailable (see the Worker log).", "");
  if (dl) {
    out.push(`Release downloads (GitHub, all time): ${dl.total}${dl.delta == null ? "" : `, ${dl.delta >= 0 ? "+" : ""}${dl.delta} since the last email`}`,
      ...(dl.stale ? [`  Counts last received ${dl.stale.slice(0, 16).replace("T", " ")} UTC; the workflow hasn't sent newer ones.`] : []),
      list(dl.rows.slice(0, 5).map((r) => [r.tag, r.downloads])), "");
  } else out.push("Release downloads: unavailable (see the Worker log).", "");
  if (posthogProject) out.push(`PostHog: https://us.posthog.com/project/${posthogProject}/web`);
  if (sendNote) out.push("", sendNote);
  const subject = `Yoke daily stats: ${ph ? views(days.report) : "n/a"} page views, ${wl ? signups(days.report) : "n/a"} sign-ups (${days.label})`;
  return { subject, text: out.join("\n") + "\n" };
}

// One failed source doesn't stop the email: it reports that part as unavailable.
async function settle(name, p) {
  try { return await p; } catch (err) { console.error(`digest ${name}:`, err?.message ?? err); return null; }
}

/** The email, plus the download total to store once it has been sent. Writes nothing. */
export async function buildDigest(env, now = new Date()) {
  const days = reportDays(now);
  const [ph, visitors, wl, dl] = await Promise.all([
    env.POSTHOG_API_KEY ? settle("posthog", posthogStats(env, days)) : null,
    env.POSTHOG_API_KEY ? settle("visitors", visitorStats(env)) : null,
    settle("waitlist", waitlistStats(env, days)),
    settle("downloads", releaseDownloads(env, now)),
  ]);
  if (ph) ph.visitors = visitors;
  if (dl) dl.delta = await settle("download snapshot", downloadsDelta(env, days.report, dl.total));
  const email = render(days, ph, wl, dl, env.POSTHOG_API_KEY ? "" : "POSTHOG_API_KEY is not set on the Worker.", env.POSTHOG_PROJECT_ID);
  return { ...email, snapshot: dl && { day: days.report, total: dl.total } };
}

export async function sendDigest(env, now = new Date()) {
  if (!env.DIGEST_TO) return { skipped: "DIGEST_TO not set" };
  const { subject, text, snapshot } = await buildDigest(env, now);
  const sent = await sendMail(env, { kind: "digest", to: env.DIGEST_TO, subject, text });
  if (!sent.id) return { ...sent, subject };
  // A snapshot that fails to save makes the next email count from an older baseline, so the result says so.
  // null: there was no download total to save.
  let snapshotSaved = null;
  if (snapshot) {
    try {
      await saveSnapshot(env, snapshot.day, snapshot.total);
      snapshotSaved = true;
    } catch (err) {
      console.error("digest download snapshot save:", err?.message ?? err);
      snapshotSaved = false;
    }
  }
  return { ...sent, subject, snapshotSaved };
}

/** POST /api/admin/digest[?dry=1]; the caller has already checked the admin token. */
export async function handleDigest(request, env, url) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "POST" });
  if (url.searchParams.get("dry") === "1") {
    const { subject, text } = await buildDigest(env);
    return json(200, { ok: true, dry: true, to: env.DIGEST_TO || null, subject, text });
  }
  const sent = await sendDigest(env);
  return json(sent.id ? 200 : 502, { ok: !!sent.id, ...sent });
}
