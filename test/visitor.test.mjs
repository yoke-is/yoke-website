// The one-day visitor id: src/visitor.js, and public/analytics.js sending it in a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import worker from "../src/worker.js";
import { handleVisitor, forgetVisitorDays } from "../src/visitor.js";
import { d1 } from "./d1.mjs";
import { withBrowser, chromePath } from "./browser.mjs";

const NOON = new Date("2026-12-11T20:00:00Z");
const makeEnv = (over = {}) => ({ IP_SALT: "salt", DB: d1(["0029_visitor_days.sql"]), ...over });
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

test("no id with Do Not Track, without an address, or when the database fails", async () => {
  const env = makeEnv();
  assert.equal((await ask(env, { dnt: "1" })).status, 204);
  assert.equal((await ask(env, { ip: null })).status, 503);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM visitor_days").get().n, 0);
  assert.equal((await ask(makeEnv({ DB: { prepare() { throw new Error("down"); } } }))).status, 503);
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

// Loads the page twice and returns each page view's distinct_id, as PostHog would receive it.
async function pageViews(visitor, { asks = "" } = {}) {
  const seen = [];
  let asked = 0;
  await withBrowser(async ({ origin, send, sleep }) => {
    // PostHog sends nothing from a browser that says it is headless or automated, as a bot.
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator, 'webdriver', { get: () => false })" });
    await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
    if (asks) await send("Page.addScriptToEvaluateOnNewDocument", { source: asks });
    for (let load = 1; load <= 2; load++) {
      await send("Page.navigate", { url: `${origin}/terms` });
      for (let i = 0; i < (asks ? 20 : 80) && seen.length < load; i++) await sleep(100);
    }
  }, async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/ph/visitor") { asked++; return visitor(); }
    if (/^\/ph\/(e|i|batch)\b/.test(path) && request.method === "POST") {
      const raw = Buffer.from(await request.arrayBuffer());
      const text = raw[0] === 0x1f ? gunzipSync(raw).toString() : raw.toString();
      const body = JSON.parse(text.startsWith("data=") ? Buffer.from(decodeURIComponent(text.slice(5)), "base64").toString() : text);
      for (const e of [body.batch ?? body].flat()) if (e.event === "$pageview") seen.push(e.properties.distinct_id);
      return Response.json({ status: 1 });
    }
    return new Response(null, { status: 404 });
  });
  return { seen, asked };
}

test("in a browser, two page loads send the day's id", { skip: !chromePath, timeout: 60000 }, async () => {
  const { seen } = await pageViews(() => Response.json({ id: "day-abc" }));
  assert.deepEqual(seen, ["day-abc", "day-abc"]);
});

test("in a browser, a page without an id still sends its view, under a random one", { skip: !chromePath, timeout: 60000 }, async () => {
  const { seen } = await pageViews(() => new Response(null, { status: 503 }));
  assert.equal(seen.length, 2);
  assert.notEqual(seen[0], seen[1]);
  for (const id of seen) assert.doesNotMatch(id, /^day-/);
});

for (const [name, signal] of [["doNotTrack", "'1'"], ["globalPrivacyControl", "true"]]) {
  test(`in a browser, ${name} asks for no id and sends nothing`, { skip: !chromePath, timeout: 60000 }, async () => {
    const asks = `Object.defineProperty(navigator, '${name}', { get: () => ${signal} })`;
    assert.deepEqual(await pageViews(() => Response.json({ id: "day-abc" }), { asks }), { seen: [], asked: 0 });
  });
}
