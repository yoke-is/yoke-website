// Run: node --test test/sender-limits.test.mjs. Every public rate limit counts an IPv6 sender by its /64.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../src/worker.js";
import { handleMakeLog } from "../src/logs.js";

const json = (body) => ({ headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const ENDPOINTS = [
  ["/api/waitlist", "", json({ email: "a@b.co" })],
  ["/api/signup", "signup:", json({ email: "a@b.co" })],
  ["/api/changelog/subscribe", "changelog:", json({ email: "a@b.co" })],
  ["/api/blog/subscribe", "changelog:", json({ email: "a@b.co" })],
  ["/ph/e/", "", { body: "{}" }],
  ["/ph/app", "app-events:", json({})],
  ["/ph/visitor", "visitor:", { method: "GET" }],
  ["/api/tickets", "", json({})],
  ["/api/tickets/thread", "", { method: "GET" }],
  ["/api/logs", "logs:", json({ text: "x" })],
];

for (const [path, scope, init] of ENDPOINTS) {
  test(`${path} counts IPv6 by the /64 and IPv4 by the address`, async () => {
    // The limiter refuses every call, so nothing gets past it to the database, mail or PostHog.
    const keys = [];
    const limiter = { limit: async ({ key }) => (keys.push(key), { success: false }) };
    const env = { IP_SALT: "salt", RESEND_API_KEY: "re_test", LOG_LINKS: "on", POSTHOG_PROJECT_KEY: "phc_test", APP_EVENTS_RL: limiter, WAITLIST_RL: limiter, TICKETS_RL: limiter, POSTHOG_RL: limiter, THREAD_RL: limiter };
    const from = async (ip) => {
      const request = new Request(`https://yoke.is${path}`, {
        method: "POST", ...init, headers: { ...init.headers, ...(ip && { "cf-connecting-ip": ip }) },
      });
      // New log links are off on the site, which answers before it counts: `true` turns them on. Nothing reads
      // LOG_LINKS yet; it is set for when that secret decides instead (#51).
      const res = await (path === "/api/logs" ? handleMakeLog(request, env, true) : worker.fetch(request, env, { waitUntil() {} }));
      assert.equal(res.status, 429, ip);
      return keys.at(-1);
    };
    const first = await from("2001:db8:0:7::1");
    assert.equal(await from("2001:db8:0:7:ffff:ffff:ffff:ffff"), first, "same /64");
    assert.notEqual(await from("2001:db8:0:8::1"), first, "the next /64");
    // IPv4, and a request with no address, keep the hashes already stored.
    const hash = (sender) => scope + createHash("sha256").update(`salt:${sender}`).digest("hex");
    assert.equal(await from("203.0.113.9"), hash("203.0.113.9"));
    assert.equal(await from(""), hash("unknown"));
  });
}
