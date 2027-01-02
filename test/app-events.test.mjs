// Run: node --test test/app-events.test.mjs. POST /ph/app: the apps' usage events, checked and passed on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { EVENTS, FEATURES, forPostHog, handleAppEvents, MAX_BODY, MAX_EVENTS } from "../src/app-events.js";

const NOW = Date.parse("2026-12-24T17:20:00Z");
const AT = "2026-12-24T17:00:00Z";
const ID = "5f0c1b7e-3a52-4c1d-9e0b-2d6f8a714c90";
const ADDRESS = "203.0.113.7";

/** One batch with every event and field, as the Mac app may send it. */
const example = () => ({
  v: 1, source: "mac", id: ID, app: "0.1.36", os: "27", chip: "arm64",
  events: [
    { event: "app_installed", at: AT },
    { event: "app_first_counted", at: AT, why: "updated" },
    { event: "app_launched", at: AT },
    { event: "app_updated", at: AT, from: "0.1.35" },
    { event: "app_day", at: AT, hours: 6, projects: "2-5", agents: "6-20", people: "1", agent_kinds: ["claude", "codex"], signed_in: true, voice: false, ai: true },
    { event: "app_feature_used", at: AT, feature: "message_sent", count: 14 },
    { event: "app_problem", at: AT, kind: "update_failed" },
  ],
});
const only = (event) => ({ ...example(), events: [event] });

const env = (over = {}) => ({
  IP_SALT: "salt", POSTHOG_PROJECT_KEY: "phc_test", APP_EVENTS_RL: { limit: async () => ({ success: true }) },
  // Anything read from or written to the database fails the test.
  DB: { prepare: () => { throw new Error("the database was used"); } }, ...over,
});
const post = (body, headers = {}) => new Request("https://yoke.is/ph/app", {
  method: "POST",
  body: typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body),
  headers: {
    "content-type": "application/json", "cf-connecting-ip": ADDRESS, "x-forwarded-for": ADDRESS, "user-agent": "Yoke/0.1.36 secret-ua",
    cookie: "a=secret", "accept-language": "secret-language", ...headers,
  },
});

/** Runs `act` with a stand-in PostHog, and gives back what reached it and what was logged. */
async function withPostHog(act, answer = () => new Response('{"status":1}')) {
  const seen = [], logged = [];
  const real = { fetch: globalThis.fetch, error: console.error, log: console.log };
  globalThis.fetch = async (url, init) => { seen.push({ url: String(url), init }); return answer(init); };
  console.error = console.log = (...line) => logged.push(line.join(" "));
  try { return { result: await act(), seen, logged }; } finally { globalThis.fetch = real.fetch; console.error = real.error; console.log = real.log; }
}
const answered = async (res) => [res.status, await res.json()];

test("a batch with every event reaches PostHog whole, with the site's key and nothing about who sent it", async () => {
  const { result, seen, logged } = await withPostHog(() => handleAppEvents(post(example()), env(), NOW));
  assert.deepEqual(await answered(result), [202, { ok: true }]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://us.i.posthog.com/batch/");
  assert.equal(seen[0].init.method, "POST");
  assert.deepEqual(seen[0].init.headers, { "content-type": "application/json" });
  assert.doesNotMatch(JSON.stringify(seen[0]), /203\.0\.113|secret/);
  const base = { source: "mac", app: "0.1.36", os: "27", chip: "arm64", $process_person_profile: false, $geoip_disable: true };
  const as = (event, own = {}) => ({ event, distinct_id: ID, timestamp: AT, properties: { ...base, ...own } });
  assert.deepEqual(JSON.parse(seen[0].init.body), {
    api_key: "phc_test",
    batch: [
      as("app_installed"),
      as("app_first_counted", { why: "updated" }),
      as("app_launched"),
      as("app_updated", { from: "0.1.35" }),
      as("app_day", { hours: 6, projects: "2-5", agents: "6-20", people: "1", agent_kinds: ["claude", "codex"], signed_in: true, voice: false, ai: true }),
      as("app_feature_used", { feature: "message_sent", count: 14 }),
      as("app_problem", { kind: "update_failed" }),
    ],
  });
  assert.deepEqual(logged, []);
});

// Written out here, not read from the code: each app may send these words, and one that isn't taken costs it the batch.
const COUNTED = {
  mac: `
    chat board library memory deploy shipped inbox people settings
    message_sent direct_message_sent voice_used sketch_attached screenshot_taken short_recorded
    project_added agent_added agent_retired autonomy_changed job_changed
    task_created task_moved task_changed inbox_item_answered search call
    library_item_added memory_saved project_shared person_invited item_link_made
    preview_deployed page_made_public stop_used
    settings_accounts settings_agents settings_anonymous_usage settings_appearance settings_automatic_staffing
    settings_autonomy settings_blogs settings_credits settings_guidelines settings_help settings_idle_agents
    settings_integrations settings_keep_improving settings_knightwatch_reviews settings_macs settings_memory
    settings_1password settings_plow settings_previews_from_removed_projects settings_push_to_talk
    settings_read_aloud settings_risk_levels settings_shipped_chart settings_stop_everything
    settings_text_replacements settings_tool_paths_on_this_mac settings_try_a_bot settings_updates
    settings_usage_limits settings_what_leaves_the_mac settings_your_macs settings_your_voice
    settings_accounts_on_your_other_macs settings_concierge settings_disk_space settings_drag_to_capture settings_pull_requests settings_keyboard_shortcuts settings_sending_messages settings_shared_projects settings_your_phone`,
  ios: `
    projects waiting settings paired unpaired signed_in signed_out
    message_sent voice_used notification_opened call stop_used`,
};
for (const [source, words] of Object.entries(COUNTED)) {
  const features = words.trim().split(/\s+/);
  test(`the whole example batch is passed on with each feature ${source} counts`, async () => {
    for (const feature of features) {
      const body = { ...example(), source };
      body.events[5].feature = feature;
      const { result, seen } = await withPostHog(() => handleAppEvents(post(body), env(), NOW));
      assert.equal(result.status, 202, feature);
      const { batch } = JSON.parse(seen[0].init.body);
      assert.equal(batch.length, 7, feature);
      assert.deepEqual([batch[5].properties.source, batch[5].properties.feature], [source, feature]);
    }
  });
  test(`nothing else is on ${source}'s list`, () => assert.deepEqual([...FEATURES[source]].sort(), features.sort()));
}

const REFUSED = {
  "an extra field on the batch": { ...example(), name: "Dana" },
  "an extra field on an event": only({ event: "app_launched", at: AT, project: "Yoke" }),
  "another event's field": only({ event: "app_launched", at: AT, count: 1 }),
  "an unknown event": only({ event: "app_opened", at: AT }),
  "an event named for something every object has": only({ event: "constructor", at: AT }),
  "PostHog's own event": only({ event: "$identify", at: AT }),
  "PostHog's own property": only({ event: "app_launched", at: AT, $ip: ADDRESS }),
  "free text for a feature": only({ event: "app_feature_used", at: AT, feature: "wrote to Dana about the launch", count: 1 }),
  "free text for a problem": only({ event: "app_problem", at: AT, kind: "couldn't open /Users/dana/plan" }),
  "free text for a version": only({ event: "app_updated", at: AT, from: "0.1.35 on Dana's Mac" }),
  "a version with a line after it": only({ event: "app_updated", at: AT, from: "0.1.35\nDana" }),
  "free text for the app's version": { ...example(), app: "dana" },
  "free text for the system": { ...example(), os: "Dana's Mac" },
  "the system's full version": { ...example(), os: "27.3.0" },
  "an unknown chip": { ...example(), chip: "M9 Dana" },
  "an unknown source": { ...example(), source: "web" },
  "an id that isn't a random UUID": { ...example(), id: "dana@example.com" },
  "a UUID made from a clock and a Mac's address": { ...example(), id: "5f0c1b7e-3a52-11ee-9e0b-2d6f8a714c90" },
  "another version of the format": { ...example(), v: 2 },
  "a missing field": only({ event: "app_updated", at: AT }),
  "a feature with no count": only({ event: "app_feature_used", at: AT, feature: "chat" }),
  "a count of none": only({ event: "app_feature_used", at: AT, feature: "chat", count: 0 }),
  "a count that isn't whole": only({ event: "app_feature_used", at: AT, feature: "chat", count: 1.5 }),
  "a count too big to be one": only({ event: "app_feature_used", at: AT, feature: "chat", count: 100_001 }),
  "a count as text": only({ event: "app_feature_used", at: AT, feature: "chat", count: "14" }),
  "a feature of the other app": only({ event: "app_feature_used", at: AT, feature: "notification_opened", count: 1 }),
  "a feature in a list": only({ event: "app_feature_used", at: AT, feature: ["chat"], count: 1 }),
  "more hours than a day has": only({ event: "app_day", at: AT, hours: 25 }),
  "an exact number for a range": only({ event: "app_day", at: AT, projects: 3 }),
  "an unknown agent kind": only({ event: "app_day", at: AT, agent_kinds: ["claude", "Dana's agent"] }),
  "the same agent kind twice": only({ event: "app_day", at: AT, agent_kinds: ["claude", "claude"] }),
  "the iPhone's own field from a Mac": only({ event: "app_day", at: AT, paired: true }),
  "a yes or no as text": only({ event: "app_day", at: AT, signed_in: "dana" }),
  "a time that isn't on the hour": only({ event: "app_launched", at: "2026-12-24T17:04:00Z" }),
  "a time with seconds": only({ event: "app_launched", at: "2026-12-24T17:00:09Z" }),
  "a day that doesn't exist": only({ event: "app_launched", at: "2026-12-32T17:00:00Z" }),
  "an hour that doesn't exist": only({ event: "app_launched", at: "2026-12-23T24:00:00Z" }),
  "a time more than 8 days old": only({ event: "app_launched", at: "2026-12-16T17:00:00Z" }),
  "a time more than a day ahead": only({ event: "app_launched", at: "2026-12-25T18:00:00Z" }),
  "no time": only({ event: "app_launched" }),
  "no events": { ...example(), events: [] },
  "events that aren't a list": { ...example(), events: { event: "app_launched", at: AT } },
  "an event that is nothing": only(null),
  "an event that is a list": only([]),
  "a batch that is a list": [example()],
  "a batch that is nothing": "null",
  "a field named __proto__": JSON.stringify(example()).replace('"v":1', '"v":1,"__proto__":{"name":"Dana"}'),
  "an event's field named __proto__": JSON.stringify(only({ event: "app_launched", at: AT })).replace('"at"', '"__proto__":{"name":"Dana"},"at"'),
  "words that aren't JSON": "dana",
  "no body": "",
};
for (const [what, body] of Object.entries(REFUSED)) {
  test(`${what} is refused, with nothing passed on`, async () => {
    const { result, seen, logged } = await withPostHog(() => handleAppEvents(post(body), env(), NOW));
    assert.deepEqual(await answered(result), [400, { ok: false, error: "not_on_the_list" }]);
    assert.deepEqual([seen, logged], [[], []]);
  });
}

// A crash report, as the app may send it: every field, and no other.
const CRASHED = Date.parse("2027-01-13T08:00:00Z");
const crash = (over = {}, batch = {}) => ({
  v: 1, source: "mac", id: "5b0c9f0e-3d5a-4c7e-9a41-0f6d2b8e7c13", app: "0.1.57", os: "27", chip: "arm64",
  events: [{
    event: "app_crash", at: "2027-01-12T12:00:00Z", kind: "panic", ended_app: true, main_thread: false,
    macos: "27.3.1", model: "Mac16,11", build: "9E87C022-64DD-3028-81A4-D0AA2027218B",
    stack: [18350212, 18349004, 9120448, 771320], test: false, ...over,
  }], ...batch,
});

test("a crash report reaches PostHog as an exception, from the start of Yoke's program, with nothing about who sent it", async () => {
  const { result, seen, logged } = await withPostHog(() => handleAppEvents(post(crash()), env(), CRASHED));
  assert.deepEqual(await answered(result), [202, { ok: true }]);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].init.headers, { "content-type": "application/json" });
  assert.doesNotMatch(JSON.stringify(seen[0]), /203\.0\.113|secret/);
  const frame = (instruction_addr) => ({ platform: "native", lang: "rust", in_app: true, image_addr: "0x0", instruction_addr });
  assert.deepEqual(JSON.parse(seen[0].init.body), {
    api_key: "phc_test",
    batch: [{
      event: "$exception", distinct_id: "5b0c9f0e-3d5a-4c7e-9a41-0f6d2b8e7c13", timestamp: "2027-01-12T12:00:00Z",
      properties: {
        source: "mac", app: "0.1.57", os: "27", chip: "arm64",
        kind: "panic", ended_app: true, main_thread: false, macos: "27.3.1", model: "Mac16,11", test: false,
        $exception_list: [{
          type: "panic", value: "", mechanism: { handled: false },
          stacktrace: { type: "raw", frames: [frame("0xbc4f8"), frame("0x8b2ac0"), frame("0x117fbcc"), frame("0x1180084")] },
        }],
        $debug_images: [{ type: "macho", debug_id: "9E87C022-64DD-3028-81A4-D0AA2027218B", image_addr: "0x0", arch: "arm64" }],
        $process_person_profile: false, $geoip_disable: true,
      },
    }],
  });
  assert.deepEqual(logged, []);
});

test("takes each kind of crash, each Mac, and a report with no position in Yoke", () => {
  const take = (over, batch) => forPostHog(crash(over, batch), CRASHED)?.[0].properties;
  for (const kind of ["panic", "segv", "bus", "ill", "trap", "fpe", "abrt"]) assert.equal(take({ kind })?.$exception_list[0].type, kind);
  for (const model of ["Mac16,11", "MacBookPro18,3", "MacBookAir10,1", "MacBook10,1", "MacPro7,1", "Macmini9,1", "iMac21,1", "iMacPro1,1", "VirtualMac2,1"]) assert.equal(take({ model })?.model, model);
  assert.equal(take({ macos: "27.0" })?.macos, "27.0");
  assert.equal(take({}, { chip: "x86_64" }).$debug_images[0].arch, "x86_64");
  assert.equal(take({ ended_app: false }).$exception_list[0].mechanism.handled, true);
  assert.equal(take({ stack: Array(64).fill(2 ** 30) }).$exception_list[0].stacktrace.frames.length, 64);
  assert.equal("stacktrace" in take({ stack: [] }).$exception_list[0], false);
  assert.equal(take({ test: true }).test, true);
});

const NO_CRASH = {
  "an extra field": crash({ message: "couldn't open /Users/dana/plan" }),
  "an extra field on the batch": crash({}, { name: "Dana" }),
  "PostHog's own field": crash({ $ip: ADDRESS }),
  "the iPhone as its source": crash({}, { source: "ios" }),
  "one with a count beside it": crash({}, { events: [...crash().events, { event: "app_launched", at: "2027-01-12T12:00:00Z" }] }),
  "two in one batch": crash({}, { events: [...crash().events, ...crash().events] }),
  "the hour it happened": crash({ at: "2027-01-12T17:00:00Z" }),
  "a day too long ago": crash({ at: "2027-01-04T12:00:00Z" }),
  "another kind": crash({ kind: "hang" }),
  "free text for a kind": crash({ kind: "panic: Dana's plan" }),
  "a kind in a list": crash({ kind: ["panic"] }),
  "a yes as text": crash({ ended_app: "true" }),
  "a yes as a number": crash({ main_thread: 1 }),
  "a test as text": crash({ test: "Dana" }),
  "only macOS's major version": crash({ macos: "27" }),
  "text after macOS's version": crash({ macos: "27.3.1 on Dana's Mac" }),
  "a line after macOS's version": crash({ macos: "27.3.1\n" }),
  "text before macOS's version": crash({ macos: "Dana 27.3.1" }),
  "a person's name shaped like a model": crash({ model: "Dana16,11" }),
  "a name before the model": crash({ model: "DanaMac16,11" }),
  "a name inside the model": crash({ model: "MacDana16,11" }),
  "text after the model": crash({ model: "Mac16,11 Dana" }),
  "an iPhone's model": crash({ model: "iPhone18,1" }),
  "a build in small letters": crash({ build: "9e87c022-64dd-3028-81a4-d0aa2027218b" }),
  "a build with text after it": crash({ build: "9E87C022-64DD-3028-81A4-D0AA2027218B Dana" }),
  "a build with text before it": crash({ build: "Dana 9E87C022-64DD-3028-81A4-D0AA2027218B" }),
  "a build that isn't an id": crash({ build: "Dana" }),
  "65 positions": crash({ stack: Array(65).fill(1) }),
  "a position as text": crash({ stack: [18350212, "Dana"] }),
  "a position in a list": crash({ stack: [[18350212]] }),
  "a position that isn't whole": crash({ stack: [1.5] }),
  "a position before the program": crash({ stack: [-1] }),
  "the program's very start": crash({ stack: [0] }),
  "a real memory address": crash({ stack: [0x104a3c000] }),
  "positions that aren't a list": crash({ stack: { length: 1, 0: 18350212 } }),
  "one position alone": crash({ stack: 18350212 }),
  "the old word for a crash": crash({}, { events: [{ event: "app_problem", at: "2027-01-12T12:00:00Z", kind: "crash" }] }),
};
for (const field of ["at", ...Object.keys(EVENTS.mac.app_crash)]) {
  NO_CRASH[`no ${field}`] = crash({ [field]: undefined });
  NO_CRASH[`nothing for ${field}`] = crash({ [field]: null });
}
for (const [what, body] of Object.entries(NO_CRASH)) {
  test(`a crash report with ${what} is refused, with nothing passed on`, async () => {
    const { result, seen, logged } = await withPostHog(() => handleAppEvents(post(body), env(), CRASHED));
    assert.deepEqual(await answered(result), [400, { ok: false, error: "not_on_the_list" }]);
    assert.deepEqual([seen, logged], [[], []]);
  });
}

test("the README's crash report is one the site takes", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const [, example] = readme.split("A crash report, with every field it needs:")[1].split(/```(?:json)?\n/);
  assert.deepEqual(JSON.parse(example), crash());
});

test("one bad event among good ones refuses the whole batch", async () => {
  const body = example();
  body.events.push({ event: "app_launched", at: AT, note: "Dana" });
  const { result, seen } = await withPostHog(() => handleAppEvents(post(body), env(), NOW));
  assert.equal(result.status, 400);
  assert.deepEqual(seen, []);
});

test("a field sent twice is passed on once, as checked", async () => {
  const body = JSON.stringify(only({ event: "app_problem", at: AT, kind: "update_failed" })).replace('"kind"', '"kind":"Dana","kind"');
  const { result, seen } = await withPostHog(() => handleAppEvents(post(body), env(), NOW));
  assert.equal(result.status, 202);
  assert.doesNotMatch(seen[0].init.body, /Dana/);
});

test("takes a week offline, a day before its hours are known, and the iPhone's own features", () => {
  const take = (body) => forPostHog(body, NOW)?.length;
  assert.equal(take(only({ event: "app_launched", at: "2026-12-17T17:00:00Z" })), 1);
  assert.equal(take(only({ event: "app_day", at: AT, projects: "0", agent_kinds: [] })), 1);
  const phone = (feature) => ({ ...only({ event: "app_feature_used", at: AT, feature, count: 1 }), source: "ios" });
  assert.equal(take(phone("notification_opened")), 1);
  assert.equal(take(phone("board")), undefined);
  assert.equal(take({ ...only({ event: "app_day", at: AT, paired: true, signed_in: false }), source: "ios" }), 1);
});

test("300 events are taken and 301 aren't; a body past 64 KiB is refused without being read to its end", async () => {
  const many = (n) => ({ ...example(), events: Array.from({ length: n }, () => ({ event: "app_feature_used", at: AT, feature: "settings_previews_from_removed_projects", count: 100_000 })) });
  assert.equal(MAX_EVENTS, 300);
  assert.ok(JSON.stringify(many(300)).length < MAX_BODY, "a full batch fits");
  assert.equal(forPostHog(many(300), NOW).length, 300);
  assert.equal(forPostHog(many(301), NOW), null);

  let pulled = 0;
  const body = new ReadableStream({ pull(c) { if (++pulled > 1000) c.close(); else c.enqueue(new Uint8Array(1024).fill(32)); } });
  const long = new Request("https://yoke.is/ph/app", { method: "POST", body, duplex: "half", headers: { "content-type": "application/json" } });
  const { result, seen } = await withPostHog(() => handleAppEvents(long, env(), NOW));
  assert.equal(result.status, 400);
  assert.ok(pulled < 70, `read ${pulled} of 1000 pieces`);
  assert.deepEqual(seen, []);
});

test("one address has a limit, counted apart and by a salted hash, before its body is read", async () => {
  const keys = [];
  const limited = env({ APP_EVENTS_RL: { limit: async ({ key }) => (keys.push(key), { success: false }) } });
  const request = post(example());
  const { result, seen } = await withPostHog(() => handleAppEvents(request, limited, NOW));
  assert.deepEqual(await answered(result), [429, { ok: false, error: "rate_limited" }]);
  assert.equal(result.headers.get("retry-after"), "60");
  assert.match(keys[0], /^app-events:[0-9a-f]{64}$/);
  assert.equal(request.bodyUsed, false);
  assert.deepEqual(seen, []);
});

const quiet = { limit: async () => { throw new Error("limiter down"); } };
for (const [what, over] of Object.entries({
  "no project token": { POSTHOG_PROJECT_KEY: "" }, "no limiter": { APP_EVENTS_RL: undefined }, "a limiter that fails": { APP_EVENTS_RL: quiet }, "no salt": { IP_SALT: "" },
})) {
  test(`${what} takes nothing, and the app keeps the batch`, async () => {
    const { result, seen } = await withPostHog(() => handleAppEvents(post(example()), env(over), NOW));
    assert.deepEqual(await answered(result), [503, { ok: false, error: "unavailable" }]);
    assert.deepEqual(seen, []);
  });
}

for (const [what, answer] of Object.entries({
  "is down": () => { throw new TypeError(`fetch failed for ${ID}`); },
  "answers an error": () => new Response(`no: ${ID}`, { status: 500 }),
  "refuses the token": () => new Response(`no: ${ID}`, { status: 401 }),
  "sends it elsewhere": () => new Response(null, { status: 302, headers: { location: "https://example.com/" } }),
})) {
  test(`when PostHog ${what} the app keeps the batch, and the log says nothing of what was in it`, async () => {
    const { result, seen, logged } = await withPostHog(() => handleAppEvents(post(example()), env(), NOW), answer);
    assert.deepEqual(await answered(result), [503, { ok: false, error: "unavailable" }]);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].init.redirect, "manual");
    assert.equal(logged.length, 1);
    assert.doesNotMatch(logged[0], /5f0c1b7e|phc_|203\.0\.113/);
  });
}

test("the Worker sends /ph/app here and never to the page proxy, and a web page can't post to it", async () => {
  const at = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString().replace(".000", "");
  const fetchIt = (request) => worker.fetch(request, env(), { waitUntil() {} });
  const body = only({ event: "app_launched", at });
  const { result, seen } = await withPostHog(async () => [
    await fetchIt(post(body)),
    await fetchIt(new Request("https://yoke.is/ph/app")),
    await fetchIt(new Request("https://yoke.is/ph/app", { method: "OPTIONS", headers: { origin: "https://example.com" } })),
    await fetchIt(post(body, { origin: "https://example.com" })),
    await fetchIt(new Request("https://yoke.is/ph/app/", { method: "POST", body: "{}" })),
  ]);
  assert.deepEqual(result.map((r) => r.status), [202, 405, 405, 403, 404]);
  assert.ok(result.every((r) => !r.headers.get("access-control-allow-origin")));
  assert.equal(seen.length, 1);
});

test("wrangler.toml has the limiter with a number of its own, and no token", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /\[\[ratelimits\]\]\nname = "APP_EVENTS_RL"\nnamespace_id = "1013"\nsimple = \{ limit = 20, period = 60 \}/);
  const ids = [...toml.matchAll(/^namespace_id = "(\d+)"/gm)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(toml, /^POSTHOG_PROJECT_KEY = "" /m);
});
