// Run: node --test test/handbook.test.mjs — the Operating Handbook's chapters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { build, CHAPTERS, PARTS } from "../tools/handbook.mjs";
import { PRINCIPLES } from "../tools/principles.mjs";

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

test("handbook: the index and the links between chapters match a fresh build, and name every chapter", () => {
  for (const [file, text] of Object.entries(build())) assert.equal(read(file), text, `run: node tools/handbook.mjs (${file})`);
  assert.deepEqual([...CHAPTERS].sort(), chapters.map((f) => f.slice(0, -5)).sort());
  const index = read("index.html");
  assert.deepEqual([...index.matchAll(/<h3 id="[^"]+"><a href="\/handbook\/([^"]+)"/g)].map((m) => m[1]), CHAPTERS);
  CHAPTERS.forEach((slug, i) => assert.ok(read(`${slug}.html`).includes(`<span>Chapter ${i + 1}</span>`), `${slug} is chapter ${i + 1}`));
  for (const p of PARTS) for (const slug of p.chapters) assert.match(read(`${slug}.html`), new RegExp(`class="principle-line wrap">From the principle <a href="/principles/${p.id}">${p.name}</a>`), slug);
  for (const p of PARTS) {
    const heading = index.match(new RegExp(`<h2 id="${p.id}">(.*?)</h2>`))[1];
    assert.equal(heading.replace(/<[^>]+>/g, ""), p.name);
    assert.ok(heading.includes(`<span class="accent">${p.accent}</span>`), `${p.name}: ${p.accent} is amber`);
  }
  const ids = [...index.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, [...new Set(ids)]);
});

test("handbook: its principles are the site's, and its links lead to pages that exist", () => {
  const byName = (list, key) => list.map((p) => `${p[key]}: ${p.name}`).sort();
  assert.deepEqual(byName(PARTS, "id"), byName(PRINCIPLES, "slug"));
  for (const f of [...chapters, "index.html"]) {
    const main = read(f).match(/<main[\s\S]*<\/main>/)[0];
    for (const [, path] of main.matchAll(/href="\/([^"#]*)/g)) {
      const file = path.endsWith("/") ? `${path}index.html` : `${path}.html`;
      assert.ok(existsSync(new URL(`../public/${file}`, import.meta.url)), `${f}: /${path}`);
    }
  }
});
