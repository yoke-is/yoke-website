// Run: node --test test/visitor.test.mjs   (nothing reaches PostHog)
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import worker from "../src/worker.js";
import { visitorId } from "../src/visitor.js";
import { withBrowser, chromePath } from "./browser.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the visitor checks");

const env = { IP_SALT: "salt" };
const from = (ip, ua = "UA") => new Request("https://yoke.is/ph/visitor", { headers: { ...(ip ? { "cf-connecting-ip": ip } : {}), "user-agent": ua } });
const noon = new Date("2026-12-24T20:00:00Z");

test("a visitor keeps one id for a Pacific day, and gets a new one the next", async () => {
  const id = await visitorId(from("203.0.113.7"), env, noon);
  assert.match(id, /^day_[0-9a-f]{32}$/);
  assert.equal(await visitorId(from("203.0.113.7"), env, new Date("2026-12-25T07:59:00Z")), id, "11:59 pm Pacific, though past midnight UTC");
  assert.notEqual(await visitorId(from("203.0.113.7"), env, new Date("2026-12-25T08:01:00Z")), id, "12:01 am Pacific");
});

test("another address, browser or secret is another visitor; one IPv6 network is one", async () => {
  const id = await visitorId(from("203.0.113.7"), env, noon);
  assert.notEqual(await visitorId(from("203.0.113.8"), env, noon), id);
  assert.notEqual(await visitorId(from("203.0.113.7", "Other"), env, noon), id);
  assert.notEqual(await visitorId(from("203.0.113.7"), { IP_SALT: "other" }, noon), id);
  assert.equal(await visitorId(from("2001:db8:1:2::1"), env, noon), await visitorId(from("2001:db8:1:2:aaaa::9"), env, noon));
  assert.notEqual(await visitorId(from("2001:db8:1:2::1"), env, noon), await visitorId(from("2001:db8:1:3::1"), env, noon));
});

test("/ph/visitor answers the id and is never cached; without the secret or an address there is none", async () => {
  const res = await worker.fetch(from("203.0.113.7"), env, {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match((await res.json()).id, /^day_[0-9a-f]{32}$/);
  assert.deepEqual(await (await worker.fetch(from("203.0.113.7"), {}, {})).json(), { id: null });
  assert.deepEqual(await (await worker.fetch(from(null), env, {})).json(), { id: null });
});

// What the page sends: the distinct_id of each $pageview, unpacked as PostHog would.
async function views(visitor, pages = 1, dnt = false) {
  const got = [];
  let stored;
  await withBrowser(async (b) => {
    // posthog-js sends nothing for a browser that says it is headless or automated.
    await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })" });
    const version = "149.0.0.0";
    await b.send("Emulation.setUserAgentOverride", { userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`,
      userAgentMetadata: { brands: [{ brand: "Chromium", version: "149" }], platform: "macOS", platformVersion: "15.0", architecture: "arm", model: "", mobile: false } });
    if (dnt) {
      await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' })" });
      await b.send("Page.navigate", { url: `${b.origin}/signup` });
      for (let i = 0; i < 300 && !(await b.evaluate("window.posthog?.__loaded === true").catch(() => false)); i++) await b.sleep(30);
      assert.equal(await b.evaluate("window.posthog?.__loaded"), true, "PostHog started");
      await b.sleep(1500);
      return;
    }
    for (let n = 1; n <= pages; n++) {
      await b.send("Page.navigate", { url: `${b.origin}/signup?n=${n}` });
      for (let i = 0; i < 300 && got.length < n; i++) await b.sleep(30);
      assert.equal(got.length, n, `page ${n} sent its view`);
    }
    stored = await b.evaluate(`document.cookie + "|" + localStorage.length + "|" + sessionStorage.length`);
  }, async (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/ph/visitor") return visitor(request);
    if (request.method !== "POST" || !url.pathname.startsWith("/ph/")) return new Response("{}", { headers: { "content-type": "application/json" } });
    const raw = Buffer.from(await request.arrayBuffer());
    const text = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw).toString()
      : raw.toString().startsWith("data=") ? Buffer.from(new URLSearchParams(raw.toString()).get("data"), "base64").toString() : raw.toString();
    const body = JSON.parse(text);
    for (const e of [body.batch ?? body].flat()) if (e.event === "$pageview") got.push(e);
    return Response.json({ status: 1 });
  });
  return { got, stored };
}
const idOf = (e) => e.distinct_id ?? e.properties.distinct_id;

test("the page's views carry the day's id, two pages the same one, with nothing kept in the browser", { skip: !chromePath, timeout: 60000 }, async () => {
  const { got, stored } = await views(() => worker.fetch(from("203.0.113.7"), env, {}), 2);
  const want = await visitorId(from("203.0.113.7"), env);
  assert.deepEqual(got.map(idOf), [want, want]);
  assert.equal(got[0].properties.$process_person_profile, false, "still no person profile");
  assert.equal(stored, "|0|0");
});

test("a visitor who sends Do Not Track isn't counted", { skip: !chromePath, timeout: 60000 }, async () => {
  assert.deepEqual((await views(() => worker.fetch(from("203.0.113.7"), env, {}), 1, true)).got, []);
});

test("a page that can't get an id still sends its view, under another one", { skip: !chromePath, timeout: 60000 }, async () => {
  for (const answer of [() => new Response("no", { status: 503 }), () => Response.json({ id: null }),
    async () => { await new Promise((r) => setTimeout(r, 2000)); return Response.json({ id: "day_late" }); }]) {
    const { got } = await views(answer);
    assert.ok(idOf(got[0]));
    assert.doesNotMatch(idOf(got[0]), /^day_/);
  }
});
