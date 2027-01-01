// The numbers on the page, read from PostHog with a fixed set of queries. Nothing from a request reaches a
// query but the range, which is one of RANGES.
//
// Anyone can send events to a public PostHog project, so names from it (pages, referrers, versions) are
// untrusted text, and the counts are a guide, not proof.

export const RANGES = [7, 30, 90];
/** Under this many installs, only that there were some is told. */
export const FEW = 5;

const TZ = "America/Los_Angeles";
const DAY_MS = 86_400_000;
const TIMEOUT_MS = 15_000;
/** PostHog runs three of a project's queries at once. */
const AT_ONCE = 3;
const LOCAL_DAY = `toDate(toTimeZone(timestamp, '${TZ}'))`;
/** Events a copy of Yoke for Mac sends under its own id. Crash reports have an id of their own each. */
const MAC = "properties.source = 'mac' AND toString(properties.app) != '0.0.0' AND event IN " +
  "('app_installed', 'app_first_counted', 'app_launched', 'app_updated', 'app_day', 'app_feature_used', 'app_problem')";

const pacificDate = (ms) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

/** The `count` Pacific days that end yesterday, oldest first. Steps from noon UTC, so a clock change repeats none. */
export function daysEnding(now, count) {
  const today = Date.parse(`${pacificDate(now)}T12:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(today - (count - i) * DAY_MS).toISOString().slice(0, 10));
}

const few = (n) => (n > 0 && n < FEW ? `<${FEW}` : n);

/** `today` is the day after the last of `days`. */
export function queries(days, today) {
  // A week more than the range, for the average before its first day.
  const between = (from, to = days.at(-1)) =>
    `timestamp > now() - INTERVAL ${days.length + 3} DAY AND ${LOCAL_DAY} BETWEEN toDate('${from}') AND toDate('${to}')`;
  const all = between(days[0]);
  const range = between(days[7]);
  const VIEWS = "event = '$pageview' AND properties.$host = 'yoke.is'";
  const top = (what, extra = "") =>
    `SELECT toString(${what}) AS name, count() AS n FROM events WHERE ${VIEWS} AND ${range} ${extra} ` +
    "GROUP BY name ORDER BY n DESC, name LIMIT 10";
  const macs = (field, event) =>
    `SELECT toString(properties.${field}) AS name, uniq(distinct_id) AS n FROM events WHERE ${MAC} AND event = '${event}' ` +
    `AND ${range} GROUP BY name ORDER BY n DESC, name LIMIT 10`;
  const DOWNLOADS = `event = 'release_downloads' AND ${between(days[0], today)}`;
  const latest = (field) => `argMax(toInt(toString(properties.${field})), timestamp) AS ${field}`;
  return {
    site: {
      by_day: `SELECT toString(${LOCAL_DAY}) AS day, uniqIf(distinct_id, startsWith(distinct_id, 'day-')) AS visitors, ` +
        `count() AS views FROM events WHERE ${VIEWS} AND ${all} GROUP BY day ORDER BY day LIMIT 200`,
      pages: top("properties.$pathname"),
      referrers: top("properties.$referring_domain", "AND properties.$referring_domain NOT IN ('yoke.is', '$direct', '')"),
      countries: top("properties.$geoip_country_code"),
    },
    apps: {
      by_day: `SELECT toString(${LOCAL_DAY}) AS day, uniqIf(distinct_id, event = 'app_installed') AS installed, ` +
        `uniq(distinct_id) AS active FROM events WHERE ${MAC} AND ${all} GROUP BY day ORDER BY day LIMIT 200`,
      versions: "SELECT version, count() AS n FROM (SELECT distinct_id, argMax(toString(properties.app), timestamp) AS version " +
        `FROM events WHERE ${MAC} AND ${range} GROUP BY distinct_id) GROUP BY version ORDER BY n DESC, version DESC LIMIT 10`,
      features: macs("feature", "app_feature_used"),
      problems: macs("kind", "app_problem"),
    },
    downloads: {
      // GitHub's counts are running totals, sent once a day. A day sent twice counts once, as it last was.
      by_day: `SELECT day, sum(dmg) AS total FROM (SELECT toString(${LOCAL_DAY}) AS day, toString(properties.tag) AS tag, ` +
        `${latest("dmg")} FROM events WHERE ${DOWNLOADS} GROUP BY day, tag) GROUP BY day ORDER BY day LIMIT 200`,
      releases: `SELECT toString(properties.tag) AS tag, ${latest("dmg")}, ${latest("updates")} FROM events ` +
        `WHERE ${DOWNLOADS} GROUP BY tag LIMIT 1000`,
    },
    relay: {
      hours: "SELECT toString(toTimeZone(timestamp, 'UTC')) AS hour, sumIf(toInt(toString(properties.requests)), event = 'relay_hour') AS requests, " +
        "sumIf(toInt(toString(properties.errors_5xx)), event = 'relay_hour') AS errors, " +
        "maxIf(toInt(toString(properties.rooms)), event = 'rooms_hour') AS rooms " +
        "FROM events WHERE event IN ('relay_hour', 'rooms_hour') AND timestamp > now() - INTERVAL 25 HOUR GROUP BY hour ORDER BY hour LIMIT 30",
    },
  };
}

async function ask(env, query) {
  const res = await fetch(`https://us.posthog.com/api/projects/${encodeURIComponent(env.POSTHOG_PROJECT_ID)}/query/`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.POSTHOG_READ_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
    // The key goes to PostHog and nowhere it points to.
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Its words can quote the request, so only the status is told.
  if (res.status !== 200) throw new Error(`PostHog answered ${res.status}`);
  const { results } = await res.json();
  if (!Array.isArray(results)) throw new Error("PostHog sent no results");
  return results;
}

/** Runs `jobs`, AT_ONCE at a time. Each one's rows, or its error. */
async function inTurn(jobs) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < jobs.length) {
      const i = next++;
      try { out[i] = { rows: await jobs[i]() }; } catch (error) { out[i] = { error }; }
    }
  }));
  return out;
}

const named = (rows) => rows.map(([name, n]) => ({ name: String(name ?? ""), n: Number(n) }));

const macs = (rows) => named(rows).map((row) => ({ ...row, n: few(row.n) }));

/** One entry a day from the first day with a number: a day without one before that wasn't counted, and isn't zero. */
function byDay(days, rows, fields) {
  const found = new Map(rows.map(([day, ...n]) => [day, n.map(Number)]));
  const first = days.findIndex((d) => found.has(d));
  if (first < 0) return [];
  return days.slice(first).map((day) => {
    const n = found.get(day) ?? fields.map(() => 0);
    return { day, ...Object.fromEntries(fields.map((f, i) => [f, n[i]])) };
  });
}

/** The .dmg downloads from each morning's total to the next one's, which are mostly the first day's. A day
 * without both isn't told. */
function downloadsByDay(days, today, rows) {
  const totals = new Map(rows.map(([day, n]) => [day, Number(n)]));
  return days.flatMap((day, i) => {
    const [before, after] = [totals.get(day), totals.get(days[i + 1] ?? today)];
    // A release taken down takes its count with it, which is no day's downloads.
    return before === undefined || after === undefined || after < before ? [] : [{ day, downloads: after - before }];
  });
}

/** The installs of `days`, added up. When a day's number is held back, only what the other days show: with an
 * exact total, that day could be worked out. */
function installs(days) {
  const shown = days.map((d) => d.installed);
  const sum = shown.reduce((n, one) => n + (typeof one === "number" ? one : 1), 0);
  return shown.some((n) => typeof n !== "number") ? `${sum}+` : sum;
}

const newestFirst = (a, b) => b.tag.localeCompare(a.tag, "en", { numeric: true });

const shape = {
  site: (days, r) => ({
    by_day: byDay(days, r.by_day, ["visitors", "views"]),
    pages: named(r.pages), referrers: named(r.referrers), countries: named(r.countries),
  }),
  apps: (days, r) => {
    const by_day = byDay(days, r.by_day, ["installed", "active"]).map((d) => ({ ...d, installed: few(d.installed), active: few(d.active) }));
    return {
      by_day, installed: installs(by_day.filter((d) => d.day >= days[7])),
      versions: macs(r.versions), features: macs(r.features), problems: macs(r.problems),
    };
  },
  downloads: (days, r, today) => {
    const releases = r.releases.map(([tag, dmg, updates]) => ({ tag: String(tag), dmg: Number(dmg), updates: Number(updates) }));
    return {
      by_day: downloadsByDay(days, today, r.by_day),
      // No totals sent isn't the same as no downloads.
      total: releases.length ? releases.reduce((sum, { dmg }) => sum + dmg, 0) : null,
      releases: releases.sort(newestFirst).slice(0, 10),
    };
  },
  relay: (_, r) => ({
    hours: r.hours.map(([hour, requests, errors, rooms]) => ({ hour, requests: Number(requests), errors: Number(errors), rooms: Number(rooms ?? 0) })),
  }),
};

/** Every total on the page for the `range` days that end yesterday. A part that failed has `ok: false` and no numbers. */
export async function readTotals(env, range, now) {
  const days = daysEnding(now, range + 7);
  const today = pacificDate(now);
  const asked = Object.entries(queries(days, today)).flatMap(([part, all]) => Object.entries(all).map(([name, sql]) => ({ part, name, sql })));
  const answers = await inTurn(asked.map(({ sql }) => () => ask(env, sql)));
  const out = { read_at: new Date(now).toISOString(), day: days.at(-1), days: range, parts_ok: true };
  for (const part of Object.keys(shape)) {
    const rows = {};
    let error;
    asked.forEach((q, i) => {
      if (q.part !== part) return;
      rows[q.name] = answers[i].rows;
      error ??= answers[i].error;
    });
    try {
      if (error) throw error;
      out[part] = { ok: true, ...shape[part](days, rows, today) };
    } catch (err) {
      console.error(`analytics: ${part} not read:`, err?.message ?? "error");
      out[part] = { ok: false, error: "unavailable" };
      out.parts_ok = false;
    }
  }
  return out;
}
