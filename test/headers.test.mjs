import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { build } from "../tools/llms.mjs";
import { TEXT_ASSETS } from "../src/text-assets.js";
import worker from "../src/worker.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const generated = () => [...Object.keys(build()).map((p) => `/${p}`), "/blog/rss.xml"].sort();
const runWorkerFirst = () => JSON.parse(read("wrangler.toml").match(/^run_worker_first = (\[[\s\S]*?\])/m)[1].replace(/#.*$/gm, "").replace(/,\s*\]/, "]"));

test("text assets: the Worker's list is exactly the llms files, every Markdown copy and the blog feed", () => {
  assert.ok(existsSync(new URL("../public/blog/rss.xml", import.meta.url)), "the blog feed is still at /blog/rss.xml");
  assert.deepEqual(Object.keys(TEXT_ASSETS).sort(), generated());
  const type = { txt: "text/plain", md: "text/markdown", xml: "application/rss+xml" };
  for (const [p, t] of Object.entries(TEXT_ASSETS)) assert.equal(t, type[p.split(".").pop()], p);
});

test("text assets: wrangler.toml sends each of them to the Worker first", () => {
  const first = runWorkerFirst();
  const covers = (rule, p) => (rule.endsWith("*") ? p.startsWith(rule.slice(0, -1)) : rule === p);
  for (const p of Object.keys(TEXT_ASSETS)) assert.ok(first.some((rule) => covers(rule, p)), `${p} is in run_worker_first`);
  // Wrangler refuses to deploy a rule that another one already covers.
  for (const p of first) assert.deepEqual(first.filter((rule) => covers(rule, p)), [p]);
});

test("text assets: _headers sets no Content-Type, which production ignores", () => {
  assert.doesNotMatch(read("public/_headers"), /Content-Type:/);
});

test("text assets: the Worker serves them with charset=utf-8 and the site's headers", async () => {
  const env = { ASSETS: { fetch: async () => new Response("– ’ →", { headers: { "content-type": "text/markdown", etag: '"e1"' } }) } };
  for (const [p, t] of Object.entries(TEXT_ASSETS)) {
    const res = await worker.fetch(new Request(`https://yoke.is${p}`), env, {});
    assert.equal(res.headers.get("content-type"), `${t}; charset=utf-8`, p);
    assert.equal(await res.text(), "– ’ →", p);
  }
  const res = await worker.fetch(new Request("https://yoke.is/docs.md"), env, {});
  assert.equal(res.headers.get("etag"), '"e1"');
  assert.equal(res.headers.get("cache-control"), "public, max-age=0, must-revalidate, no-transform");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(res.headers.get("content-security-policy"), /^default-src 'self';.*object-src 'none'$/);
  assert.equal(res.headers.get("content-security-policy"), read("public/_headers").match(/Content-Security-Policy: (.*)/)[1]);
});
