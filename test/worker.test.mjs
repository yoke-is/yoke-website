// Run: node --test test/*.test.mjs   (Node 22+, no dependencies; D1, rate limiter and Resend are faked)
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { normalizeEmail, FORWARD_HEADERS } from "../src/worker.js";

function fakeEnv({ limit = Infinity, failInsert = false, resendKey } = {}) {
  const rows = new Map();
  let calls = 0;
  return {
    rows,
    IP_SALT: "salt",
    RESEND_API_KEY: resendKey,
    WAITLIST_RL: { limit: async () => ({ success: ++calls <= limit }) },
    DB: {
      prepare: () => ({
        bind: (email, created_at, ip_hash, user_agent) => ({
          run: async () => {
            if (failInsert) throw new Error("D1 down");
            if (rows.has(email)) return { meta: { changes: 0 } };
            rows.set(email, { created_at, ip_hash, user_agent });
            return { meta: { changes: 1 } };
          },
        }),
      }),
    },
    ASSETS: { fetch: async () => new Response("asset") },
  };
}

function ctx() {
  const pending = [];
  return { pending, waitUntil: (p) => pending.push(p) };
}

const post = (body, headers = {}) =>
  new Request("https://yoke.is/api/waitlist", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", "user-agent": "UA".repeat(300), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const formPost = (body) => new Request("https://yoke.is/api/waitlist", {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body,
});

test("valid sign-up returns 200 ok:true and stores a hashed IP, trimmed UA, lowercase email", async () => {
  const env = fakeEnv();
  const res = await worker.fetch(post({ email: "  Ada@Example.COM " }), env, ctx());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, confirmation: false });
  const row = env.rows.get("ada@example.com");
  assert.match(row.ip_hash, /^[0-9a-f]{64}$/);
  assert.ok(!row.ip_hash.includes("203.0.113.9"));
  assert.equal(row.user_agent.length, 200);
});

test("duplicate sign-up is idempotent: 200 ok:true, one row, no second email", async () => {
  const env = fakeEnv();
  const c = ctx();
  await worker.fetch(post({ email: "a@b.co" }), env, c);
  const res = await worker.fetch(post({ email: "A@B.co" }), env, c);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, confirmation: false });
  assert.equal(env.rows.size, 1);
  assert.equal(c.pending.length, 1);
});

test("confirmation is true only for a new sign-up while sending is configured", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}");
  try {
    const env = fakeEnv({ resendKey: "re_test" });
    assert.deepEqual(await (await worker.fetch(post({ email: "a@b.co" }), env, ctx())).json(), { ok: true, confirmation: true });
    assert.deepEqual(await (await worker.fetch(post({ email: "a@b.co" }), env, ctx())).json(), { ok: true, confirmation: false });
    const page = await worker.fetch(formPost("email=n%40b.co"), env, ctx());
    assert.match(await page.text(), /Check your inbox/);
    const repeat = await worker.fetch(formPost("email=n%40b.co"), env, ctx());
    assert.doesNotMatch(await repeat.text(), /Check your inbox/);
    assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
    assert.match(page.headers.get("cache-control"), /no-transform/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("invalid email and bad JSON are 400 ok:false", async () => {
  for (const body of [{ email: "nope" }, { email: "a@b" }, {}, "{not json", { email: 42 }]) {
    const res = await worker.fetch(post(body), fakeEnv(), ctx());
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal((await res.json()).ok, false);
  }
});

test("rate limit returns 429", async () => {
  const env = fakeEnv({ limit: 1 });
  assert.equal((await worker.fetch(post({ email: "a@b.co" }), env, ctx())).status, 200);
  assert.equal((await worker.fetch(post({ email: "c@d.co" }), env, ctx())).status, 429);
});

test("D1 failure is 503, never ok:true", async () => {
  const res = await worker.fetch(post({ email: "a@b.co" }), fakeEnv({ failInsert: true }), ctx());
  assert.equal(res.status, 503);
  assert.equal((await res.json()).ok, false);
});

test("cross-origin POST is refused; GET is 405", async () => {
  assert.equal((await worker.fetch(post({ email: "a@b.co" }, { origin: "https://evil.example" }), fakeEnv(), ctx())).status, 403);
  assert.equal((await worker.fetch(new Request("https://yoke.is/api/waitlist"), fakeEnv(), ctx())).status, 405);
});

test("non-JS form posts get an HTML page for success and for errors, never JSON", async () => {
  const env = fakeEnv({ limit: 2 });
  const ok = await worker.fetch(formPost("email=x%40y.co"), env, ctx());
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /^text\/html/);
  const okText = await ok.text();
  assert.match(okText, /send the download link/);
  assert.doesNotMatch(okText, /Check your inbox/);
  assert.match(okText, /<h1/);
  assert.ok(env.rows.has("x@y.co"));
  const bad = await worker.fetch(formPost("email=nope"), env, ctx());
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /Not saved/);
  const limited = await worker.fetch(formPost("email=z%40y.co"), env, ctx());
  assert.equal(limited.status, 429);
  assert.match(limited.headers.get("content-type"), /^text\/html/);

  const cross = formPost("email=a%40b.co");
  cross.headers.set("origin", "https://evil.example");
  const forbidden = await worker.fetch(cross, fakeEnv(), ctx());
  assert.equal(forbidden.status, 403);
  assert.match(await forbidden.text(), /form on yoke\.is/);
  const unsalted = fakeEnv();
  delete unsalted.IP_SALT;
  const down = await worker.fetch(formPost("email=a%40b.co"), unsalted, ctx());
  assert.equal(down.status, 503);
  assert.match(down.headers.get("content-type"), /^text\/html/);
});

test("declared content-length over the cap is 413 without reading the body", async () => {
  let read = false;
  const req = { method: "POST", url: "https://yoke.is/api/waitlist",
    headers: new Headers({ "content-type": "application/x-www-form-urlencoded", "content-length": "5000" }),
    text: async () => { read = true; return ""; } };
  const res = await worker.fetch(req, fakeEnv(), ctx());
  assert.equal(res.status, 413);
  assert.match(await res.text(), /too large/);
  assert.equal(read, false);
});

test("missing IP_SALT fails closed with 503 and stores nothing", async () => {
  const env = fakeEnv();
  delete env.IP_SALT;
  const res = await worker.fetch(post({ email: "a@b.co" }), env, ctx());
  assert.equal(res.status, 503);
  assert.equal(env.rows.size, 0);
});

// A body with no content-length, sent in pieces; counts how many pieces were read.
function streamed(chunks, size) {
  let pulled = 0;
  const body = new ReadableStream({
    pull(c) { if (pulled++ < chunks) c.enqueue(new Uint8Array(size).fill(120)); else c.close(); },
  });
  return { body, pulled: () => pulled };
}

test("a streamed body with no content-length stops being read at the cap", async () => {
  const s = streamed(1000, 1024);
  const req = new Request("https://yoke.is/api/waitlist", {
    method: "POST", headers: { "content-type": "application/json" }, body: s.body, duplex: "half",
  });
  assert.equal((await worker.fetch(req, fakeEnv(), ctx())).status, 413);
  assert.ok(s.pulled() < 10, `read ${s.pulled()} pieces of 1000`);
});

test("oversized body is 413; same-origin Origin is accepted; text/plain is 400", async () => {
  const big = post({ email: "a@b.co", pad: "x".repeat(3000) });
  assert.equal((await worker.fetch(big, fakeEnv(), ctx())).status, 413);
  assert.equal((await worker.fetch(post({ email: "a@b.co" }, { origin: "https://yoke.is" }), fakeEnv(), ctx())).status, 200);
  const plain = post("a@b.co", { "content-type": "text/plain" });
  assert.equal((await worker.fetch(plain, fakeEnv(), ctx())).status, 400);
});

test("confirmation email: plain text via Resend when the key exists, skipped without it", async () => {
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response("{}"); };
  try {
    const c = ctx();
    await worker.fetch(post({ email: "a@b.co" }), fakeEnv({ resendKey: "re_test" }), c);
    await Promise.all(c.pending);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, "https://api.resend.com/emails");
    assert.deepEqual(sent[0].body.to, ["a@b.co"]);
    assert.equal(sent[0].body.html, undefined);
    const c2 = ctx();
    await worker.fetch(post({ email: "c@d.co" }), fakeEnv(), c2);
    assert.deepEqual(await Promise.all(c2.pending), [{ skipped: true }]);
    assert.equal(sent.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("other paths go to static assets; unknown /api paths 404 JSON", async () => {
  assert.equal(await (await worker.fetch(new Request("https://yoke.is/"), fakeEnv(), ctx())).text(), "asset");
  assert.equal((await worker.fetch(new Request("https://yoke.is/api/x"), fakeEnv(), ctx())).status, 404);
});

test("normalizeEmail rejects overlong addresses", () => {
  assert.equal(normalizeEmail(`${"a".repeat(250)}@b.co`), null);
});

test("/ph proxy: a body past the cap is refused unread and unsent; the rate limit is per visitor", async () => {
  const POSTHOG_MAX_BODY = 512 * 1024;   // as in src/worker.js
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (target, init) => { seen.push({ target, body: init.body }); return new Response("{}"); };
  try {
    const declared = new Request("https://yoke.is/ph/e/", { method: "POST", body: "x", headers: { "content-length": String(POSTHOG_MAX_BODY + 1) } });
    assert.equal((await worker.fetch(declared, fakeEnv(), ctx())).status, 413);
    const s = streamed(10000, 1024);
    const chunked = new Request("https://yoke.is/ph/batch/", { method: "POST", body: s.body, duplex: "half" });
    assert.equal((await worker.fetch(chunked, fakeEnv(), ctx())).status, 413);
    assert.ok(s.pulled() <= POSTHOG_MAX_BODY / 1024 + 2, `read ${s.pulled()} pieces of 10000`);
    assert.equal(seen.length, 0, "nothing reached PostHog");
    const ok = await worker.fetch(new Request("https://yoke.is/ph/e/", { method: "POST", body: "hello" }), fakeEnv(), ctx());
    assert.equal(ok.status, 200);
    assert.equal(new TextDecoder().decode(seen[0].body), "hello", "a small body is passed on whole");

    const keys = [];
    const env = { ...fakeEnv(), POSTHOG_RL: { limit: async ({ key }) => (keys.push(key), { success: keys.length <= 2 }) } };
    const hit = (ip) => worker.fetch(new Request("https://yoke.is/ph/flags/?v=2", { method: "POST", body: "{}", headers: { "cf-connecting-ip": ip } }), env, ctx());
    assert.deepEqual([(await hit("203.0.113.7")).status, (await hit("203.0.113.7")).status, (await hit("203.0.113.7")).status], [200, 200, 429]);
    assert.match(keys[0], /^[0-9a-f]{64}$/, "keyed by a salted hash, never the IP");
    assert.equal(seen.length, 3, "the limited request didn't reach PostHog");
    for (const p of ["/ph/static/array.js", "/ph/array/phc_x/config.js"]) {
      assert.equal((await worker.fetch(new Request(`https://yoke.is${p}`, { headers: { "cf-connecting-ip": "203.0.113.7" } }), env, ctx())).status, 200, `${p} isn't limited`);
    }
    const broken = { ...fakeEnv(), POSTHOG_RL: { limit: async () => { throw new Error("limiter down"); } } };
    const quiet = console.error; console.error = () => {};
    try { assert.equal((await worker.fetch(new Request("https://yoke.is/ph/e/", { method: "POST", body: "x" }), broken, ctx())).status, 200, "a limiter error lets it through"); } finally { console.error = quiet; }
    const exact = await worker.fetch(new Request("https://yoke.is/ph/e/", { method: "POST", body: new Uint8Array(POSTHOG_MAX_BODY) }), fakeEnv(), ctx());
    assert.equal(exact.status, 200, "exactly the cap is accepted");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("wrangler.toml binds the /ph rate limit the proxy reads", async () => {
  const { readFileSync } = await import("node:fs");
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /\[\[ratelimits\]\]\nname = "POSTHOG_RL"\nnamespace_id = "\d+"\nsimple = \{ limit = \d+, period = 60 \}/);
});

test("/ph proxy: ingestion vs static host, no cookies, visitor IP to ingestion only as X-Forwarded-For, no Set-Cookie back", async () => {
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (target, init) => {
    seen.push({ target, headers: init.headers, method: init.method, body: init.body });
    return new Response("{}", { status: 200, headers: { "set-cookie": "ph=1", "content-type": "application/json" } });
  };
  try {
    const private_ = ["cookie", "authorization", "x-forwarded-for", "x-real-ip", "cf-connecting-ip", "cf-connecting-ipv6",
      "true-client-ip", "cf-pseudo-ipv4", "cf-ipcountry", "forwarded", "x-forwarded-host"];
    const sent = Object.fromEntries(private_.map((h) => [h, "secret"]));
    sent["cf-connecting-ip"] = "203.0.113.7";
    const req = new Request("https://yoke.is/ph/e/?compression=gzip-js", {
      method: "POST", body: "x", headers: { ...sent, "user-agent": "UA", "content-type": "text/plain", "accept-language": "en" },
    });
    const res = await worker.fetch(req, fakeEnv(), ctx());
    await worker.fetch(new Request("https://yoke.is/ph/static/array.js", { headers: { "cf-connecting-ip": "203.0.113.7" } }), fakeEnv(), ctx());
    assert.equal(seen[0].target, "https://us.i.posthog.com/e/?compression=gzip-js");
    assert.equal(seen[0].method, "POST");
    // The visitor IP goes to ingestion only, as X-Forwarded-For built from CF-Connecting-IP (never the
    // client's own X-Forwarded-For), so PostHog can GeoIP it; a setting there decides whether it is stored.
    assert.equal(seen[0].headers.get("x-forwarded-for"), "203.0.113.7");
    for (const h of private_.filter((h) => h !== "x-forwarded-for")) assert.equal(seen[0].headers.get(h), null, h);
    assert.ok([...seen[0].headers.keys()].every((h) => FORWARD_HEADERS.includes(h) || h === "x-forwarded-for"));
    assert.equal(seen[0].headers.get("user-agent"), "UA");
    assert.equal(seen[0].headers.get("content-type"), "text/plain");
    assert.equal(seen[0].headers.get("accept-language"), "en");
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(seen[1].target, "https://us-assets.i.posthog.com/static/array.js");
    assert.equal(seen[1].body, undefined);
    assert.equal(seen[1].headers.get("x-forwarded-for"), null, "the static host never gets the IP");
    assert.equal((await worker.fetch(new Request("https://yoke.is/ph/api/projects/"), fakeEnv(), ctx())).status, 404);
    assert.equal((await worker.fetch(new Request("https://yoke.is/ph/e/", { method: "DELETE" }), fakeEnv(), ctx())).status, 404);
    assert.equal(seen.length, 2);
    // Without CF-Connecting-IP (e.g. wrangler dev) a client-sent X-Forwarded-For is never passed on.
    const spoofed = await worker.fetch(new Request("https://yoke.is/ph/e/", { method: "POST", body: "x", headers: { "x-forwarded-for": "1.2.3.4" } }), fakeEnv(), ctx());
    assert.equal(spoofed.status, 200);
    assert.equal(seen.length, 3, "the spoofed request reached ingestion");
    assert.equal(seen[2].headers.get("x-forwarded-for"), null);
    for (const p of ["/ph/i/v0/e/", "/ph/batch/", "/ph/flags/?v=2", "/ph/decide/", "/ph/array/phc_REPLACE_WITH_YOUR_PROJECT_TOKEN/config", "/ph/e"]) {
      assert.equal((await worker.fetch(new Request(`https://yoke.is${p}`, { method: "OPTIONS" }), fakeEnv(), ctx())).status, 200, p);
    }
    assert.equal((await worker.fetch(new Request("https://yoke.is/ph/ephemeral"), fakeEnv(), ctx())).status, 404);
  } finally {
    globalThis.fetch = realFetch;
  }
});
