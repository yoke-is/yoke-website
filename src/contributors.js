// yoke.is/contributors: the people the changelog credits, ordered by how many of its changes they shipped, each
// with counts by kind and a heatmap of the days they shipped on. Who shipped what comes from withContributors, as
// it does for the changelog's Contributor filter, so a count here is the number of entries its link shows.

import { CSP, esc, fmtDate, loadEntries, queryOf } from "./changelog.js";
import { withContributors } from "./changelog-credits.js";
import { SITE_NAV } from "./site-nav.js";

const KINDS = [["feature", "feature shipped", "features shipped"], ["enhancement", "enhancement shipped", "enhancements shipped"], ["bug_fix", "bug fixed", "bugs fixed"]];
const DAY = 86_400_000;
const MIN_WEEKS = 12, MAX_WEEKS = 53;

// The day a change shipped on, as the changelog dates it (Pacific time): 2026-12-23.
const pacific = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (at) => pacific.format(new Date(at));
// Days are counted as UTC midnights, so a daylight saving change never adds or drops one.
const midnight = (day) => Date.parse(`${day}T00:00:00Z`);
const keyOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const shownDay = (day) => fmtDate(`${day}T20:00:00Z`);   // midday or so in Pacific time
const changes = (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "change" : "changes"}`;

// Everyone credited with an entry, most entries first; people with as many share a rank.
export function ranked({ entries, people }) {
  const by = new Map(people.map(({ id, login }) => [id, { id, login, total: 0, kinds: {}, days: new Map() }]));
  for (const e of entries) {
    const day = dayOf(e.shippedAt);
    for (const id of e.contributors) {
      const p = by.get(id);
      p.total++;
      p.kinds[e.changeType] = (p.kinds[e.changeType] ?? 0) + 1;
      p.days.set(day, (p.days.get(day) ?? 0) + 1);
    }
  }
  const list = [...by.values()].sort((a, b) => b.total - a.total || a.login.localeCompare(b.login));
  return list.map((p) => ({ ...p, rank: list.findIndex((q) => q.total === p.total) + 1 }));
}

// The heatmaps' days: whole weeks from Sunday, from the first change's week to today, 12 at least and 53 at most.
export function span(entries, now) {
  const today = midnight(dayOf(now)), sunday = (ms) => ms - new Date(ms).getUTCDay() * DAY;
  const first = Math.min(today, ...entries.map((e) => midnight(dayOf(e.shippedAt))));
  const weeks = Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, (sunday(today) - sunday(first)) / (7 * DAY) + 1));
  return { from: sunday(today) - (weeks - 1) * 7 * DAY, to: today, weeks };
}

// One square, repeated behind every heatmap for its days; a day with changes is drawn over it.
const SQUARE = `<svg class="heat-defs" aria-hidden="true"><pattern id="heat-days" width="14" height="14" patternUnits="userSpaceOnUse"><rect class="heat-0" width="11" height="11" rx="2"/></pattern></svg>`;

function heatmap(p, { from, to, weeks }) {
  const days = [...p.days].map(([day, n]) => [midnight(day), n]).filter(([ms]) => ms >= from && ms <= to);
  const most = Math.max(0, ...days.map(([, n]) => n)), whole = (weeks - 1) * 14, width = whole + 11;
  const back = [[0, whole, 98], [whole, 14, (new Date(to).getUTCDay() + 1) * 14]]
    .map(([x, w, h]) => `<rect x="${x}" width="${w}" height="${h}" fill="url(#heat-days)"/>`).join("");
  const squares = days.map(([ms, n]) => {
    const i = (ms - from) / DAY;
    return `<rect class="heat-${Math.ceil((4 * n) / most)}" x="${Math.floor(i / 7) * 14}" y="${(i % 7) * 14}" width="11" height="11" rx="2"><title>${shownDay(keyOf(ms))}: ${changes(n)}</title></rect>`;
  }).join("");
  const said = `Changes by ${p.login} each day, ${shownDay(keyOf(from))} to ${shownDay(keyOf(to))}: ` +
    (days.length ? `some on ${days.length} ${days.length === 1 ? "day" : "days"}, at most ${most.toLocaleString("en-US")} in one day.` : "none.");
  return `<svg class="heatmap" role="img" aria-label="${esc(said)}" viewBox="0 0 ${width} 95" width="${width}" height="95">${back}${squares}</svg>`;
}

const link = (p, types = []) => `/changelog${esc(queryOf({ types, contributor: p.id }))}`;

function personHtml(p, days) {
  const by = `<span class="visually-hidden"> by ${esc(p.login)}</span>`;   // so a link says whose, read on its own
  const counts = KINDS.map(([kind, one, many]) => {
    const n = p.kinds[kind] ?? 0, body = `<span class="contributor-n">${n.toLocaleString("en-US")}</span> ${n === 1 ? one : many}`;
    return `<li>${n ? `<a href="${link(p, [kind])}">${body}${by}</a>` : `<span>${body}</span>`}</li>`;
  }).join("");
  return `      <li class="contributor" id="${esc(p.id)}">
        <span class="contributor-rank"><span class="visually-hidden">Number </span>${p.rank}</span>
        <div class="contributor-who"><h2 id="contributor-${esc(p.login.toLowerCase())}"><a href="https://github.com/${esc(p.login)}">${esc(p.login)}</a></h2><a href="${link(p)}">${changes(p.total)} shipped${by}</a></div>
        <ul class="contributor-counts">${counts}</ul>
        ${heatmap(p, days)}
      </li>`;
}

export function renderContributors(credits, now = Date.now()) {
  const list = ranked(credits), days = span(credits.entries, now);
  if (!list.length) return `    <p>Nobody is credited in the changelog yet.</p>`;
  const unknown = credits.entries.filter((e) => !e.contributors.length).length;
  const nobody = unknown ? ` ${changes(unknown)} can’t be tied to anyone and ${unknown === 1 ? "counts" : "count"} for nobody.` : "";
  return `    <p class="contributors-how"><strong>Ordered by changes shipped, all time.</strong> A change in the <a href="/changelog">changelog</a> counts for each person whose GitHub account wrote it, agents working from that account included, whoever asked for the work.${nobody} Each count opens those changes.</p>
    <p class="contributors-key">Each square is a day, ${shownDay(keyOf(days.from))} to ${shownDay(keyOf(days.to))}. The darker it is, the closer it comes to that person’s busiest day shown.</p>
    ${SQUARE}
    <ol class="contributors">
${list.map((p) => personHtml(p, days)).join("\n")}
    </ol>`;
}

function page(content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Contributors · Yoke</title>
  <meta name="description" content="The people who build Yoke, and what each of them has shipped.">
  <link rel="canonical" href="https://yoke.is/contributors">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  <script src="/account-nav.js" defer></script>
  <script type="module" src="/heading-links.mjs"></script>
  <script src="/analytics.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
    ${SITE_NAV}
  </header>
  <main id="main" class="wrap band">
    <h1>The people who <span class="accent">craft Yoke</span></h1>
${content}
    <p>Yoke is open source. GitHub lists <a href="https://github.com/yoke-is/yoke/graphs/contributors">everyone with commits in the app</a>.</p>
  </main>
  <footer class="site-footer wrap"><p><a href="/changelog">Changelog</a> · Crafted with ❤️ by <a href="/contributors">these contributors</a> · <a class="footer-x" href="https://x.com/yoke_software" aria-label="Yoke on X (@yoke_software)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg></a></p></footer>
</body>
</html>
`;
}

export async function handleContributorsPage(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  let content;
  try {
    content = renderContributors(await withContributors(env, await loadEntries(env)));
  } catch (err) {
    console.error("contributors page:", err.message);
    return new Response("The contributors couldn't load just now.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  return new Response(page(content), {
    headers: {
      "content-type": "text/html; charset=utf-8", "content-security-policy": CSP, "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin", "cache-control": "public, max-age=60, no-transform",
    },
  });
}
