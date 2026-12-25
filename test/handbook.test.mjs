// Run: node --test test/handbook.test.mjs — the Operating Handbook's chapters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../public/handbook/", import.meta.url);
const chapters = readdirSync(dir).filter((f) => f.endsWith(".html") && f !== "index.html");
const read = (f) => readFileSync(new URL(f, dir), "utf8");

test("handbook: every heading under the title can be linked to, and no id repeats", () => {
  assert.ok(chapters.length);
  for (const f of chapters) {
    const html = read(f);
    for (const [tag] of html.matchAll(/<h[23]\b[^>]*>/g)) assert.match(tag, / id="[a-z][a-z0-9-]*"/, `${f}: ${tag}`);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, [...new Set(ids)], f);
    for (const [, refs] of html.matchAll(/aria-labelledby="([^"]+)"/g)) for (const id of refs.split(" ")) assert.ok(ids.includes(id), `${f}: ${id}`);
    for (const [, page, id] of html.match(/<article class="chapter">[\s\S]*<\/article>/)[0].matchAll(/href="\/((?:docs\/)?[a-z-]+)#([^"]+)"/g)) assert.match(readFileSync(new URL(`../${page}.html`, dir), "utf8"), new RegExp(` id="${id}"`), `${f}: /${page}#${id}`);
  }
});

test("handbook: every picture is a drawing on the page, named and described for a screen reader", () => {
  for (const f of chapters) {
    const article = read(f).match(/<article class="chapter">[\s\S]*<\/article>/)[0];
    assert.doesNotMatch(article, /<img|\sstyle="|<style/, f);
    const drawings = article.match(/<svg[\s\S]*?<\/svg>/g);
    assert.ok(drawings.length, f);
    for (const svg of drawings) {
      assert.match(svg, /^<svg[^>]* role="img" aria-labelledby="([\w-]+) ([\w-]+)">\s*<title id="\1">[^<]+<\/title>\s*<desc id="\2">[^<]+<\/desc>/, f);
    }
  }
});
