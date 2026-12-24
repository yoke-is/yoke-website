// Run: node --test test/*.test.mjs   (PostHog, GitHub, Resend and D1 are faked)
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { reportDays, render, trend, buildDigest } from "../src/digest.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("reportDays picks the last complete Pacific day at the cron's 10:00 UTC, winter and summer", () => {
  assert.equal(reportDays(new Date("2026-12-12T10:00:00Z")).report, "2026-12-11"); // 2am PST
  assert.equal(reportDays(new Date("2026-07-12T10:00:00Z")).report, "2026-07-11"); // 3am PDT
  const d = reportDays(new Date("2026-12-12T10:00:00Z"));
  assert.equal(d.prev, "2026-12-10");
  assert.deepEqual(d.week, ["2026-12-11", "2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07", "2026-12-06", "2026-12-05"]);
});

test("trend", () => {
  assert.equal(trend(5, 0), "new");
  assert.equal(trend(0, 0), "-");
  assert.equal(trend(15, 10), "+50%");
  assert.equal(trend(5, 10), "-50%");
  assert.equal(trend(10, 10), "flat");
});

test("render shows each source, and says which one is missing", () => {
  const days = reportDays(new Date("2026-12-12T10:00:00Z"));
  const ph = {
    byDay: new Map([["2026-12-11", { views: 42, clicks: 7, visitors: 16 }], ["2026-12-10", { views: 21, clicks: 0, visitors: 8 }]]),
    pages: [["/", 30], ["/docs", 12]], referrers: [["news.ycombinator.com", 9]], countries: [["United States", 25]],
  };
  const wl = { byDay: new Map([["2026-12-11", 3]]), total: 17 };
  const { subject, text } = render(days, ph, wl, { total: 120, delta: 8, rows: [{ tag: "v0.1.4", downloads: 100 }] });
  assert.equal(subject, "Yoke daily stats: 42 page views, 3 sign-ups (Fri, Dec 11)");
  for (const want of ["Page views", "42", "+100%", "news.ycombinator.com", "United States", "Total on the list: 17", "120, +8 since the last email", "v0.1.4"]) {
    assert.ok(text.includes(want), want);
  }
  assert.match(text, /^  Visitors +16 +vs 8 +\(\+100% *\)  7-day avg 3\.4$/m);
  const partial = render(days, null, wl, null).text;
  assert.match(partial, /PostHog numbers unavailable/);
  assert.match(partial, /Release downloads: unavailable/);
  assert.doesNotMatch(partial, /us\.posthog\.com/, "no link without a project");
  assert.match(render(days, null, wl, null, "", "12345").text, /^PostHog: https:\/\/us\.posthog\.com\/project\/12345\/web$/m);
});

// Download counts as the workflow last sent them: v0.1.4's .dmg (50) and .zip (5).
const DOWNLOADS = [{ tag: "v0.1.4", downloads: 55, received_at: new Date().toISOString() }];
function fakeDb({ snapshot = null, downloads = DOWNLOADS } = {}) {
  const writes = [];
  return {
    writes,
    prepare: (sql) => {
      const stmt = (args = []) => ({
        all: async () => ({ results: sql.includes("release_downloads") ? downloads
          : [{ created_at: "2026-12-11T20:00:00.000Z" }, { created_at: "2026-12-12T07:30:00.000Z" }] }),
        first: async (col) => (sql.includes("count(*)") ? 9 : col === "total" ? snapshot : null),
        run: async () => { writes.push({ sql, args }); return { meta: { changes: 1 } }; },
      });
      return { ...stmt(), bind: (...args) => stmt(args) };
    },
  };
}

function fakeFetch(log) {
  return async (url, init = {}) => {
    const u = String(url);
    log.push(u);
    if (u.includes("posthog.com")) {
      const q = JSON.parse(init.body).query.query;
      return Response.json({ results: q.includes("countIf") ? [["2026-12-11", 40, 4, 13]] : [["/", 40]] });
    }
    if (u.includes("api.resend.com")) return Response.json({ id: "msg_123" });
    throw new Error("unexpected fetch " + u);
  };
}

const env = (over = {}) => ({ ADMIN_TOKEN: "t0ken", POSTHOG_API_KEY: "phx", RESEND_API_KEY: "re", DIGEST_TO: "me@example.com", DB: fakeDb({ snapshot: 50 }), ...over });
const post = (path, token = "t0ken") => new Request(`https://yoke.is${path}`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {} });

test("/api/admin/digest needs the admin token", async () => {
  globalThis.fetch = fakeFetch([]);
  assert.equal((await worker.fetch(post("/api/admin/digest", null), env(), {})).status, 401);
  assert.equal((await worker.fetch(post("/api/admin/digest", "wrong!"), env(), {})).status, 401);
  assert.equal((await worker.fetch(post("/api/admin/digest"), env({ ADMIN_TOKEN: undefined }), {})).status, 503);
});

test("dry run returns the email without sending it or storing a snapshot", async () => {
  const log = [];
  globalThis.fetch = fakeFetch(log);
  const e = env();
  const res = await worker.fetch(post("/api/admin/digest?dry=1"), e, {});
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.dry, true);
  assert.match(body.text, /Release downloads \(GitHub, all time\): 55, \+5 since the last email/);
  assert.ok(!log.some((u) => u.includes("resend")));
  assert.equal(e.DB.writes.length, 0);
});

test("the email's Visitors line comes from PostHog, counting only the ids the Worker made", async () => {
  const asked = [];
  const days = reportDays(new Date());
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes("posthog.com")) return fakeFetch([])(url, init);
    const q = JSON.parse(init.body).query.query;
    asked.push(q);
    return Response.json({ results: q.includes("countIf") ? [[days.report, 40, 4, 13]] : [] });
  };
  const { text } = await (await worker.fetch(post("/api/admin/digest?dry=1"), env(), {})).json();
  assert.match(text, /^  Visitors +13 /m);
  assert.match(text, /^  Page views +40 /m);
  assert.ok(asked.some((q) => q.includes("uniqIf(distinct_id, event = '$pageview' AND startsWith(distinct_id, 'day_')) AS visitors")));
});

test("a send goes to DIGEST_TO, returns the Resend id and stores the download snapshot", async () => {
  const log = [];
  globalThis.fetch = fakeFetch(log);
  const e = env();
  const res = await worker.fetch(post("/api/admin/digest"), e, {});
  assert.deepEqual(await res.json(), { ok: true, status: 200, id: "msg_123", subject: (await buildDigest(e)).subject, snapshotSaved: true });
  assert.ok(log.some((u) => u.includes("api.resend.com")));
  assert.equal(e.DB.writes.length, 1);
  assert.equal(e.DB.writes[0].args[1], 55);
});

test("the cron trigger sends the email", async () => {
  const log = [];
  globalThis.fetch = fakeFetch(log);
  const pending = [];
  await worker.scheduled({ cron: "0 10 * * *" }, env(), { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  assert.ok(log.some((u) => u.includes("api.resend.com")));
});

test("a failing source leaves the rest of the email", async () => {
  globalThis.fetch = async (url) => (String(url).includes("posthog") ? new Response("nope", { status: 403 }) : fakeFetch([])(url));
  const { text, subject } = await buildDigest(env());
  assert.match(text, /PostHog numbers unavailable/);
  assert.match(text, /Total on the list: 9/);
  assert.match(subject, /^Yoke daily stats: n\/a page views, \d+ sign-ups/);
});

test("reportDays never repeats or skips a day across DST changes, even near local midnight", () => {
  for (const now of ["2026-11-02T07:30:00Z", "2026-11-01T08:30:00Z", "2026-03-09T07:30:00Z", "2026-03-08T07:30:00Z"]) {
    const d = reportDays(new Date(now));
    const all = [d.report, d.prev, ...d.week.slice(2)];
    for (let i = 1; i < all.length; i++) {
      assert.equal(Date.parse(all[i - 1]) - Date.parse(all[i]), 86_400_000, `${now}: ${all}`);
    }
  }
});

test("a snapshot that fails to save after a send is reported", async () => {
  globalThis.fetch = fakeFetch([]);
  const db = fakeDb();
  const prepare = db.prepare;
  db.prepare = (sql) => (sql.startsWith("INSERT INTO download_snapshots") ? { bind: () => ({ run: async () => { throw new Error("D1 down"); } }) } : prepare(sql));
  const body = await (await worker.fetch(post("/api/admin/digest"), env({ DB: db }), {})).json();
  assert.equal(body.id, "msg_123");
  assert.equal(body.snapshotSaved, false);
});

test("a second send for the same report day counts from that day's snapshot", async () => {
  globalThis.fetch = fakeFetch([]);
  // Snapshots on the day before (40) and on the report day itself (52); the GitHub total is 55.
  const snaps = [["2026-12-10", 40], ["2026-12-11", 52]];
  const db = fakeDb();
  const prepare = db.prepare;
  db.prepare = (sql) => !sql.startsWith("SELECT total FROM download_snapshots") ? prepare(sql) : {
    bind: (day) => ({ first: async () => {
      const upTo = snaps.filter(([d]) => (sql.includes("day <= ?") ? d <= day : d < day));
      return upTo.length ? upTo[upTo.length - 1][1] : null;
    } }),
  };
  const { text } = await buildDigest(env({ DB: db }), new Date("2026-12-12T18:00:00Z"));
  assert.match(text, /all time\): 55, \+3 since the last email/);
});

test("snapshotSaved is null when there was no download total to save", async () => {
  globalThis.fetch = fakeFetch([]);
  const e = env({ DB: fakeDb({ snapshot: 50, downloads: [] }) });
  const body = await (await worker.fetch(post("/api/admin/digest"), e, {})).json();
  assert.equal(body.id, "msg_123");
  assert.equal(body.snapshotSaved, null);
  assert.equal(e.DB.writes.length, 0);
});

test("a failed send stores no download snapshot", async () => {
  globalThis.fetch = async (url, init) => (String(url).includes("resend") ? new Response("down", { status: 500 }) : fakeFetch([])(url, init));
  const e = env();
  const res = await worker.fetch(post("/api/admin/digest"), e, {});
  assert.equal(res.status, 502);
  assert.equal(e.DB.writes.length, 0);
});

test("without DIGEST_TO nothing is queried or sent", async () => {
  const log = [];
  globalThis.fetch = fakeFetch(log);
  const res = await worker.fetch(post("/api/admin/digest"), env({ DIGEST_TO: undefined }), {});
  assert.equal(res.status, 502);
  assert.equal((await res.json()).skipped, "DIGEST_TO not set");
  assert.equal(log.length, 0);
});

test("first email has totals but no change; a snapshot read failure keeps the totals", async () => {
  globalThis.fetch = fakeFetch([]);
  assert.match((await buildDigest(env({ DB: fakeDb({ snapshot: null }) }))).text, /all time\): 55\n/);
  const db = fakeDb();
  const prepare = db.prepare;
  db.prepare = (sql) => (sql.includes("download_snapshots") ? { bind: () => ({ first: async () => { throw new Error("no such table"); } }) } : prepare(sql));
  assert.match((await buildDigest(env({ DB: db }))).text, /all time\): 55\n/);
});

test("a cron run that throws is logged, not left unhandled", async () => {
  globalThis.fetch = async (url, init) => { if (String(url).includes("resend")) throw "network"; return fakeFetch([])(url, init); };
  const pending = [];
  await worker.scheduled({}, env(), { waitUntil: (p) => pending.push(p) });
  await assert.doesNotReject(Promise.all(pending));
});
