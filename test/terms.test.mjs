// Run: node --test test/terms.test.mjs  — the Terms page the home page's footer links to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../public/${path}`, import.meta.url), "utf8");
const html = await read("terms.html");

test("terms: the page has its address and is served without Cloudflare rewriting it", async () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/yoke\.is\/terms">/);
  assert.match(await read("_headers"), /^\/terms\n  Cache-Control: [^\n]*no-transform$/m);
});

test("terms: posting to YouTube means agreeing to YouTube's terms, which Google requires the page to say", () => {
  assert.match(html, /post a video to YouTube through Yoke, you agree to the <a href="https:\/\/www\.youtube\.com\/t\/terms">YouTube Terms of Service<\/a>/);
});

test("terms: every link to a section of the site's docs opens a section that exists", async () => {
  const links = [...html.matchAll(/href="\/(docs\/[a-z-]+)#([\w-]+)"/g)];
  assert.ok(links.length > 0);
  for (const [, page, id] of links) assert.ok((await read(`${page}.html`)).includes(`id="${id}"`), `${page}#${id}`);
});

// The company's name, the governing law and the date come from a person. Until they're filled in,
// this fails so an unfinished legal page can't be merged.
test("terms: no blank is left to fill in", () => {
  assert.deepEqual(html.match(/\[[A-Z][A-Z ]+\]/g) ?? [], []);
});
