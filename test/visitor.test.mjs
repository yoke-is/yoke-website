// The one-day visitor id: src/visitor.js, and public/analytics.js sending it in a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import worker from "../src/worker.js";
import { handleVisitor, forgetVisitorDays } from "../src/visitor.js";
import { d1 } from "./d1.mjs";
import { withBrowser, chromePath } from "./browser.mjs";

const NOON = new Date("2026-12-11T20:00:00Z");
const allow = { limit: async () => ({ success: true }) };
const makeEnv = (over = {}) => ({ IP_SALT: "salt", DB: d1(["0029_visitor_days.sql"]), POSTHOG_RL: allow, ...over });
const ask = async (env, { ip = "203.0.113.7", ua = "Safari", now = NOON, ...headers } = {}) => {
  const res = await handleVisitor(new Request("https://yoke.is/ph/visitor", { headers: { ...(ip ? { "cf-connecting-ip": ip } : {}), "user-agent": ua, ...headers } }), env, now);
  return { status: res.status, id: res.status === 200 ? (await res.json()).id : undefined, cache: res.headers.get("cache-control") };
};

test("one address and browser is one visitor for the day; another address or browser is another", async () => {
  const env = makeEnv();
  const first = await ask(env);
  assert.match(first.id, /^day-[0-9a-f]{32}$/);
  assert.match(first.cache, /no-store/);
  assert.equal((await ask(env, { now: new Date("2026-12-12T07:59:00Z") })).id, first.id, "still Dec 11 in California");
  assert.notEqual((await ask(env, { ip: "203.0.113.8" })).id, first.id);
  assert.notEqual((await ask(env, { ua: "Chrome" })).id, first.id);
  const six = await ask(env, { ip: "2001:db8:1:2::1" });
  assert.equal((await ask(env, { ip: "2001:db8:1:2:aaaa::9" })).id, six.id, "an IPv6 network is one address");
});

test("a new day gives a new id, and the old day's secret is deleted", async () => {
  const env = makeEnv();
  const first = await ask(env);
  const next = new Date("2026-12-12T08:01:00Z");
  assert.notEqual((await ask(env, { now: next })).id, first.id);
  await forgetVisitorDays(env, next);
  assert.deepEqual(env.DB.db.prepare("SELECT day FROM visitor_days").all().map((r) => r.day), ["2026-12-12"]);
  // The same day again gets a new secret, so the deleted one was what made the old id.
  assert.notEqual((await ask(env)).id, first.id);
});

test("both the day's secret and IP_SALT are needed to make an id", async () => {
  const env = makeEnv();
  const first = await ask(env);
  assert.notEqual((await ask({ ...env, IP_SALT: "other" })).id, first.id);
  assert.equal((await ask(makeEnv({ IP_SALT: undefined }))).status, 503);
});

test("an id comes with the time left of its Pacific day, also when the clocks change", async () => {
  const HOUR = 3600_000;
  const left = async (at) => {
    const res = await handleVisitor(new Request("https://yoke.is/ph/visitor", { headers: { "cf-connecting-ip": "203.0.113.7" } }), makeEnv(), new Date(at));
    return (await res.json()).ms_left;
  };
  assert.equal(await left("2026-12-11T20:00:00Z"), 12 * HOUR);
  assert.equal(await left("2026-12-12T07:59:59Z"), 1000);
  assert.equal(await left("2026-12-12T08:00:00Z"), 24 * HOUR);
  assert.equal(await left("2026-07-02T06:59:59Z"), 1000);
  assert.equal(await left("2026-07-02T07:00:00Z"), 24 * HOUR);
  assert.equal(await left("2026-03-08T08:00:00Z"), 23 * HOUR, "the day daylight time starts");
  assert.equal(await left("2026-11-01T07:00:00Z"), 25 * HOUR, "the day it ends");
});

test("no id with Do Not Track or Global Privacy Control, without an address, or when the database fails", async () => {
  const env = makeEnv();
  assert.equal((await ask(env, { dnt: "1" })).status, 204);
  assert.equal((await ask(env, { "sec-gpc": "1" })).status, 204);
  assert.equal((await ask(env, { ip: null })).status, 503);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM visitor_days").get().n, 0);
  assert.equal((await ask(makeEnv({ DB: { prepare() { throw new Error("down"); } } }))).status, 503);
});

test("an address that asks too often gets 429; without a working limiter nobody gets an id; neither reads the database", async () => {
  let reads = 0;
  const DB = { prepare() { reads++; throw new Error("read"); } };
  const refuse = { limit: async () => ({ success: false }) };
  const broken = { limit: async () => { throw new Error("down"); } };
  assert.equal((await ask(makeEnv({ DB, POSTHOG_RL: refuse }))).status, 429);
  assert.equal((await ask(makeEnv({ DB, POSTHOG_RL: undefined }))).status, 503);
  assert.equal((await ask(makeEnv({ DB, POSTHOG_RL: broken }))).status, 503);
  assert.equal(reads, 0);
});

test("each answer is logged by its status alone", async (t) => {
  const log = t.mock.method(console, "log", () => {});
  await ask(makeEnv());
  await ask(makeEnv({ POSTHOG_RL: { limit: async () => ({ success: false }) } }));
  await ask(makeEnv({ POSTHOG_RL: undefined }));
  assert.deepEqual(log.mock.calls.map((c) => c.arguments), [200, 429, 503].map((status) => [{ route: "/ph/visitor", status }]));
});

test("the Worker serves the id itself, and its cron deletes past days", async () => {
  const env = makeEnv();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { throw new Error(`unexpected fetch ${url}`); };
  try {
    const res = await worker.fetch(new Request("https://yoke.is/ph/visitor", { headers: { "cf-connecting-ip": "203.0.113.7" } }), env, {});
    assert.match((await res.json()).id, /^day-/);
    assert.equal((await worker.fetch(new Request("https://yoke.is/ph/visitor", { method: "POST" }), env, {})).status, 405);
    env.DB.db.exec("INSERT INTO visitor_days VALUES ('2020-01-01', 'old')");
    const pending = [];
    await worker.scheduled({ cron: "*/15 * * * *" }, env, { waitUntil: (p) => pending.push(p) });
    await Promise.allSettled(pending);
    assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM visitor_days WHERE day = '2020-01-01'").get().n, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// Loads the page twice and returns each page view's distinct_id, as PostHog would receive it, and every event.
// `between`, if given, runs in the page after the first load's view has arrived.
async function pageViews(visitor, { asks = "", between, tries = asks ? 20 : 80 } = {}) {
  const events = [];
  const seen = [];
  let asked = 0;
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    // PostHog sends nothing from a browser that says it is headless or automated, as a bot.
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator, 'webdriver', { get: () => false })" });
    await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
    if (asks) await send("Page.addScriptToEvaluateOnNewDocument", { source: asks });
    for (let load = 1; load <= 2; load++) {
      await send("Page.navigate", { url: `${origin}/terms` });
      for (let i = 0; i < tries && seen.length < load; i++) await sleep(100);
      if (load === 1 && between) await between({ send, evaluate, sleep, events });
    }
  }, async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/ph/visitor") { asked++; return visitor(); }
    if (/^\/ph\/(e|i|batch)\b/.test(path) && request.method === "POST") {
      const raw = Buffer.from(await request.arrayBuffer());
      const text = raw[0] === 0x1f ? gunzipSync(raw).toString() : raw.toString();
      const body = JSON.parse(text.startsWith("data=") ? Buffer.from(decodeURIComponent(text.slice(5)), "base64").toString() : text);
      for (const e of [body.batch ?? body].flat()) {
        events.push({ event: e.event, id: e.properties.distinct_id });
        if (e.event === "$pageview") seen.push(e.properties.distinct_id);
      }
      return Response.json({ status: 1 });
    }
    return new Response(null, { status: 404 });
  });
  return { seen, asked, events };
}

test("in a browser, two page loads send the day's id", { skip: !chromePath, timeout: 60000 }, async () => {
  const { seen } = await pageViews(() => Response.json({ id: "day-abc", ms_left: 3600_000 }));
  assert.deepEqual(seen, ["day-abc", "day-abc"]);
});

// Opens a page, clicks, lets the day end while the page can't run, then clicks and leaves without reloading.
async function acrossMidnight(visitor) {
  // A button of its own, so that nothing navigates.
  const click = `(() => { const b = document.createElement("button"); b.textContent = "Probe"; document.body.append(b); b.click(); })()`;
  let before;
  const { events } = await pageViews(visitor, {
    // Every page opens at noon in California.
    asks: `(() => { const now = Date.now, shift = ${NOON.getTime()} - now(); let later = 0; Date.now = () => now() + shift + later; window.sleepFor = (ms) => { later += ms; }; })()`,
    tries: 80,
    between: async ({ evaluate, sleep, events }) => {
      await evaluate(click);
      for (let i = 0; i < 80 && !events.some((e) => e.event === "$autocapture"); i++) await sleep(100);
      before = events.length;
      await evaluate("sleepFor(12 * 3600_000)");
      await evaluate(click);
      // What the browser tells a page that is being left, sent here because a real one's last request can get lost.
      await evaluate(`dispatchEvent(new PageTransitionEvent("pagehide"))`);
      await sleep(4000); // PostHog sends what it holds every 3 seconds.
    },
  });
  return { before: events.slice(0, before), after: events.slice(before) };
}

test("in a browser, an open page stops sending the day's id when the day ends", { skip: !chromePath, timeout: 60000 }, async () => {
  const ids = ["day-one", "day-two"];
  const { before, after } = await acrossMidnight(() => Response.json({ id: ids.shift(), ms_left: 12 * 3600_000 }));
  assert.deepEqual(before, [{ event: "$pageview", id: "day-one" }, { event: "$autocapture", id: "day-one" }]);
  // Neither the click nor leaving the page; then the next page has the new day's id.
  assert.deepEqual(after, [{ event: "$pageview", id: "day-two" }]);
});

test("in a browser, an open page without an id stops sending when the day ends too", { skip: !chromePath, timeout: 60000 }, async () => {
  const { before, after } = await acrossMidnight(() => new Response(null, { status: 503 }));
  assert.deepEqual(before.map((e) => e.event), ["$pageview", "$autocapture"]);
  assert.deepEqual(after.map((e) => e.event), ["$pageview"]);
  assert.notEqual(after[0].id, before[0].id);
});

for (const status of [429, 503]) {
  test(`in a browser, a page answered ${status} still sends its view, under a random id`, { skip: !chromePath, timeout: 60000 }, async () => {
    const { seen } = await pageViews(() => new Response(null, { status }));
    assert.equal(seen.length, 2);
    assert.notEqual(seen[0], seen[1]);
    for (const id of seen) assert.doesNotMatch(id, /^day-/);
  });
}

for (const [name, signal] of [["doNotTrack", "'1'"], ["globalPrivacyControl", "true"]]) {
  test(`in a browser, ${name} asks for no id and sends nothing`, { skip: !chromePath, timeout: 60000 }, async () => {
    const asks = `Object.defineProperty(navigator, '${name}', { get: () => ${signal} })`;
    assert.deepEqual(await pageViews(() => Response.json({ id: "day-abc", ms_left: 3600_000 }), { asks }), { seen: [], asked: 0, events: [] });
  });
}
