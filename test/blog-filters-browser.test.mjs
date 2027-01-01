import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import { CATEGORIES, TYPES, filtersOf, indexPage, postPage } from "../src/blog-render.js";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the blog filter checks");

const POSTS = CATEGORIES.map((category, i) => ({
  slug: `post-${i}`, title: `A made-up post about ${category}`, description: "What it says.", author: "Ana Example", role: "Engineer", date: "2026-12-20", type: TYPES[i % 2], category, tags: [category],
  format: i ? "post" : "live-log", latest: i ? undefined : "December 26, part two",
  body: "Intro.\n\n## December 26, part two: A long title that has to wrap on a phone\n\nWords.\n\n## December 26\n\nWords.",
}));

test("blog: on a phone the filters and a live log's entries fit the page and are easy to tap", { skip: !chromePath, timeout: 30000 }, async () => {
  const html = (text) => new Response(text, { headers: { "content-type": "text/html; charset=utf-8" } });
  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const open = async (path, sel) => {
      await send("Page.navigate", { url: origin + path });
      for (let n = 0; n < 200; n++) { if (await evaluate(`location.pathname === ${JSON.stringify(path.split("?")[0])} && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(sel)})`)) return; await sleep(30); }
      assert.fail(`${path} never showed ${sel}`);
    };
    const links = (sel) => evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((a) => { const r = a.getBoundingClientRect(); return { text: a.textContent, left: r.left, right: r.right, height: r.height }; })`);
    await open("/made/list?type=short", ".blog-filters");
    const chips = await links(".blog-filters a");
    assert.equal(chips.length, 2 + TYPES.length + CATEGORIES.length);
    for (const c of chips) assert.ok(c.left >= 0 && c.right <= 390 && c.height >= 44, JSON.stringify(c));
    assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390);
    await open("/made/log", ".blog-entries");
    for (const l of await links(".blog-entries a")) assert.ok(l.right <= 390 && l.height >= 36, JSON.stringify(l));
    assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390);
    assert.deepEqual(errors, []);
  }, (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/made/list") return html(indexPage(POSTS, filtersOf(url.searchParams)));
    if (url.pathname === "/made/log") return html(postPage(POSTS[0]));
    return new Response(null, { status: 404 });
  });
});
