import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Limiters with one namespace_id share counters across every Worker in a Cloudflare account, and the
// relay (yoke-is/yoke relay/wrangler.toml) runs in the site's account.
const RELAY = ["1002", "1003", "1004", "1005"];

test("each of the site's rate limiters has a namespace_id of its own, and none is the relay's", async () => {
  const toml = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  const ids = [...toml.matchAll(/^namespace_id = "(\d+)"/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 3);
  assert.equal(ids.length, toml.match(/^\[\[ratelimits\]\]/gm).length, "every limiter's id was read");
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "used twice");
  assert.deepEqual(ids.filter((id) => RELAY.includes(id)), [], "the relay's");
});
