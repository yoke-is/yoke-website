// The page, drawn from finished totals. Every name that came from PostHog goes through esc(): anyone can
// send one.

import { RANGES } from "./numbers.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const short = (s, max = 80) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
/** A number as a person reads it: "<5" is one held back, and "9+" a sum with some held back. */
const count = (n) => (n === "<5" ? "fewer than 5" : `${String(n).endsWith("+") ? "At least " : ""}${parseInt(n, 10).toLocaleString("en-US")}`);
/** A name such as message_sent, as words. */
const words = (name) => esc(short(name.charAt(0).toUpperCase() + name.slice(1).replaceAll("_", " ") || "Unknown"));
const plural = (n, one, many) => `${count(n)} ${parseInt(n, 10) === 1 ? one : many}`;
const date = (day, options = { month: "short", day: "numeric" }) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`));

const MISSING = "These numbers couldn't be read from PostHog just now. Reload the page to try again.";

/** The `count` days that end on `last`, oldest first. */
const daysTo = (last, count) => Array.from({ length: count }, (_, i) =>
  new Date(Date.parse(`${last}T12:00:00Z`) - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10));

/** How `day` compares with the 7 days before it, in words; nothing when one of them wasn't counted. */
function change(all, field, day) {
  const found = new Map(all.map((d) => [d.day, d[field]]));
  const [now, ...before] = daysTo(day, 8).reverse().map((d) => found.get(d));
  if ([now, ...before].some((n) => typeof n !== "number")) return "";
  const average = before.reduce((a, b) => a + b, 0) / 7;
  const by = Math.round((now - average) * 10) / 10;
  const usual = (Math.round(average * 10) / 10).toLocaleString("en-US");
  return by === 0 ? `Same as the 7-day average` : `${Math.abs(by).toLocaleString("en-US")} ${by > 0 ? "above" : "below"} the 7-day average of ${usual}`;
}

function tile(label, part, field, day) {
  const last = part.ok && part.by_day.at(-1);
  const value = !part.ok ? "Not available" : last?.day === day ? count(last[field]) : "Not counted";
  const note = part.ok && last?.day === day ? change(part.by_day, field, day) : "";
  return `<li><span class="label">${label}</span> <strong>${value}</strong>${note && ` <span class="note">${note}</span>`}</li>`;
}

/** The axis top: 1, 2 or 5 times a power of ten, and even, so its half is a whole number too. */
function axisTop(most) {
  for (let ten = 1; ; ten *= 10) for (const step of [2, 4, 10]) if (most <= step * ten) return step * ten;
}

/** Columns by day, each naming its day and number when pointed at. The same numbers are in the table below it. */
function chart(title, all, field, days, one, many) {
  const range = days.length;
  const found = new Map(all.map((d) => [d.day, d[field]]));
  const shown = days.filter((d) => found.has(d));
  if (!shown.length) return `<p class="note">None counted in these days.</p>`;
  const top = axisTop(Math.max(...shown.map((d) => (typeof found.get(d) === "number" ? found.get(d) : 4))));
  const slot = 100 / range;
  const bars = days.map((day, i) => {
    const n = found.get(day);
    if (n === undefined) return "";
    const told = `${date(day, { weekday: "short", month: "short", day: "numeric" })}: ${plural(n, one, many)}`;
    const height = typeof n === "number" ? n : 4;
    return `<g><title>${told}</title>` +
      (height ? `<rect class="bar${typeof n === "number" ? "" : " few"}" x="${((i + 0.5) * slot).toFixed(3)}%" y="${(100 - (height / top) * 100).toFixed(2)}%" height="110%" rx="4"/>` : "") +
      `<rect class="hit" x="${(i * slot).toFixed(3)}%" y="0" width="${slot.toFixed(3)}%" height="100%"/></g>`;
  }).join("");
  const began = shown[0] !== days[0] ? `<p class="note">Counted since ${date(shown[0])}.</p>` : "";
  return `<figure><figcaption>${title}</figcaption>
<div class="plot r${range}"><span class="top">${count(top)}</span><span class="half">${count(top / 2)}</span><span class="zero">0</span>
<svg role="img" aria-label="${title}, ${date(shown[0])} to ${date(days.at(-1))}. The table below has each day."><line x1="0" x2="100%" y1="0.5" y2="0.5"/><line x1="0" x2="100%" y1="50%" y2="50%"/>${bars}</svg>
<span class="from">${date(days[0])}</span><span class="to">${date(days.at(-1))}</span></div>${began}</figure>`;
}

const table = (head, rows) =>
  `<table><thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="n"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>` +
  rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td class="n">${c}</td>` : `<th scope="row">${c}</th>`)).join("")}</tr>`).join("") +
  "</tbody></table>";
const list = (title, head, rows, none) => `<div class="list"><h3>${title}</h3>${rows.length ? table(head, rows) : `<p class="note">${none}</p>`}</div>`;
function byDay(head, all, fields, days) {
  const rows = all.filter((d) => d.day >= days[0]).reverse().map((d) => [date(d.day), ...fields.map((f) => count(d[f]))]);
  return rows.length ? `<details><summary>Each day</summary>${table(["Day", ...head], rows)}</details>` : "";
}

const countries = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const country = (code) => (/^[A-Z]{2}$/.test(code) && countries.of(code)) || "Unknown";

const section = (id, title, part, draw) =>
  `<section aria-labelledby="${id}"><h2 id="${id}">${title}</h2>${part.ok ? draw(part) : `<p class="missing">${MISSING}</p>`}</section>`;

function body(t, range) {
  const { site, apps, downloads, relay } = t;
  const days = daysTo(t.day, range);
  return `<ul class="tiles" aria-label="${date(t.day, { weekday: "long", month: "long", day: "numeric" })}">
${tile("Visitors", site, "visitors", t.day)}
${tile("Page views", site, "views", t.day)}
${tile("Mac app downloads", downloads, "downloads", t.day)}
${tile("New Mac installs", apps, "installed", t.day)}
${tile("Macs used", apps, "active", t.day)}
</ul>
<nav aria-label="Days shown">${RANGES.map((n) => `<a href="/?days=${n}"${n === range ? ' aria-current="true"' : ""}>${n} days</a>`).join("")}</nav>
${section("site", "yoke.is", site, (s) => (s.by_day.length ? `${chart("Visitors a day", s.by_day, "visitors", days, "visitor", "visitors")}
${byDay(["Visitors", "Page views"], s.by_day, ["visitors", "views"], days)}` : `<p class="note">No visits counted in these days.</p>`) + `
<div class="lists">${list("Top pages", ["Page", "Views"], s.pages.map((p) => [esc(short(p.name || "Unknown")), count(p.n)]), "None in these days.")}
${list("Came from", ["Site", "Views"], s.referrers.map((p) => [esc(short(p.name)), count(p.n)]), "No other site sent anyone in these days.")}
${list("Countries", ["Country", "Views"], s.countries.map((p) => [country(p.name), count(p.n)]), "None in these days.")}</div>`)}
${section("mac", "Yoke for Mac", apps, (a) => (a.by_day.length ? `<p>${a.installed === 0 ? "No new installs" : plural(a.installed, "new install", "new installs")} counted in the last ${range} days.</p>
${chart("Macs used a day", a.by_day, "active", days, "Mac", "Macs")}
${byDay(["New installs", "Macs used"], a.by_day, ["installed", "active"], days)}` : `<p class="note">No Mac counted in these days.</p>`) + `
<div class="lists">${list("Versions in use", ["Version", "Macs"], a.versions.map((v) => [esc(short(v.name || "Unknown", 20)), count(v.n)]), "None in these days.")}
${list("Features used", ["Feature", "Macs"], a.features.map((f) => [words(f.name), count(f.n)]), "None in these days.")}
${list("Problems", ["What failed", "Macs"], a.problems.map((p) => [words(p.name.replace(/_failed$/, "")), count(p.n)]), "None in these days.")}</div>`)}
${section("downloads", "Mac app downloads", downloads, (d) => `${d.total === null ? "" : `<p>${plural(d.total, "download", "downloads")} of every release so far.</p>
`}${chart("Downloads a day", d.by_day, "downloads", days, "download", "downloads")}${byDay(["Downloads"], d.by_day, ["downloads"], days)}
<div class="lists">${list("Newest releases", ["Release", "Downloads", "Updates"], d.releases.map((r) => [esc(short(r.tag, 20)), count(r.dmg), count(r.updates)]), "None counted yet.")}</div>`)}
${section("relay", "Server, last 24 hours", relay, (r) => {
    if (!r.hours.length) return `<p class="note">No hour counted.</p>`;
    const sum = (f) => r.hours.reduce((n, h) => n + h[f], 0);
    return `<p>${plural(sum("requests"), "request", "requests")}, ${plural(sum("errors"), "server error", "server errors")} in the ${plural(r.hours.length, "hour", "hours")} counted, with at most ${plural(Math.max(...r.hours.map((h) => h.rooms)), "active project", "active projects")} in one.</p>`;
  })}
<section aria-labelledby="how"><h2 id="how">How these are counted</h2>
<ul class="how">
<li>Days run midnight to midnight, Pacific time. Today isn't shown until it ends.</li>
<li><b>Visitors</b> are different people in one day, by an id that lasts that day. Someone back the next day counts again, so days don't add up to a total. Someone who asks not to be tracked isn't counted.</li>
<li><b>Installs and Macs used</b> come from copies of Yoke that share anonymous usage. Copies too old to, and ones where it's turned off, aren't here. Under 5 shows as "fewer than 5".</li>
<li><b>Downloads</b> are GitHub's count of the .dmg files, read once each morning, so a day's count runs from that morning to the next. They include people who download twice, and our own checks.</li>
<li>Anyone can send events to a public address, so take these as a guide.</li>
</ul></section>
<p class="note">Read ${esc(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }).format(new Date(t.read_at)))} Pacific time.</p>`;
}

/** The page for `totals`, or for a Worker that has no key yet when they are null. */
export const page = (totals, range) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Yoke Analytics</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<header><h1>Yoke Analytics</h1>${totals ? `<p>${date(totals.day, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</p>` : ""}</header>
<main>${totals ? body(totals, range) : `<p class="missing">Waiting for the PostHog key. Save POSTHOG_READ_KEY and POSTHOG_PROJECT_ID under Keys in Yoke, then deploy again.</p>`}</main>
</body>
</html>
`;

export const STYLE = `:root{color-scheme:light dark;--ink:#15140F;--muted:#55534B;--page:#fff;--panel:#F6F5F1;--rule:#E5E3DD;--bar:#B07800;--display:ui-rounded,"SF Pro Rounded",system-ui,-apple-system,"Segoe UI",sans-serif}
@media (prefers-color-scheme:dark){:root{--ink:#F4F2EC;--muted:#C9C6BD;--page:#15140F;--panel:#1B1A15;--rule:#3A382F;--bar:#C08400}}
*{box-sizing:border-box}
body{margin:0 auto;padding:32px clamp(16px,4vw,48px) 48px;max-width:1100px;background:var(--page);color:var(--ink);font:400 1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
h1,h2,h3{font-family:var(--display);line-height:1.2;margin:0}
h1{font-size:2rem}h2{font-size:1.375rem}h3{font-size:1rem}
header p{margin:4px 0 0;color:var(--muted)}
section{margin-top:48px}section>p{margin:8px 0 0}
.note,.label{color:var(--muted);font-size:.875rem}
.missing{padding:16px;border-radius:8px;background:var(--panel)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:24px 0;padding:0;list-style:none}
.tiles li{padding:16px;border-radius:8px;background:var(--panel)}
.tiles span,.tiles strong{display:block}
.tiles strong{font:600 1.75rem/1.25 var(--display)}
nav{display:flex;gap:8px}
nav a{display:flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;color:inherit;text-decoration:none}
nav a:hover{background:var(--panel)}
nav a[aria-current]{background:var(--ink);color:var(--page)}
a:focus-visible,summary:focus-visible{outline:2px solid currentColor;outline-offset:2px}
figure{margin:20px 0 0}figcaption{font-weight:600}
.plot{display:grid;grid-template:"top svg" auto "half svg" 1fr "zero svg" auto ". dates" auto/auto 1fr;column-gap:8px;margin-top:12px;color:var(--muted);font-size:.8125rem;line-height:1;font-variant-numeric:tabular-nums}
.plot .top{grid-area:top;text-align:right}.plot .half{grid-area:half;align-self:center;text-align:right}.plot .zero{grid-area:zero;text-align:right}
.plot svg{grid-area:svg;width:100%;height:180px;overflow:hidden;border-bottom:1px solid var(--muted)}
.plot line{stroke:var(--rule)}
.plot .from,.plot .to{grid-area:dates;margin-top:8px}.plot .to{justify-self:end}
.bar{fill:var(--bar);transform:translateX(-50%);transform-box:fill-box}
.few{opacity:.45}
.r7 .bar{width:24px}.r30 .bar{width:min(24px,2.6%)}.r90 .bar{width:.85%}
.hit{fill:transparent}g:hover .hit{fill:var(--ink);opacity:.08}
details{margin-top:12px}summary{display:flex;align-items:center;min-height:44px;width:fit-content;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.lists{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:24px 40px;margin-top:24px}
table{width:100%;max-width:520px;border-collapse:collapse;font-size:.9375rem}
th,td{padding:8px 0;border-bottom:1px solid var(--rule);text-align:left;vertical-align:top;font-weight:400}
thead th{color:var(--muted);font-size:.8125rem}
.n{padding-left:16px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.how{padding-left:20px}.how li{margin-top:8px}
`;
