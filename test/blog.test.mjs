import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { FIELDS, build, loadPosts, parsePost, markdown, imageDimensions, cardDimensions, plainBody, loadFigures } from "../tools/blog.mjs";
import { filtersOf, indexPage } from "../src/blog-render.js";

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), "utf8");
const FRONT = `---
title: "A title"
description: "A description."
author: "A Person"
role: "A role"
date: 2026-12-15
type: short
category: "Field notes"
tags: ["a", "b"]
---
Body.
`;

test("blog: every post has the full front matter", () => {
  const posts = loadPosts();
  assert.ok(posts.length > 0);
  for (const p of posts) for (const f of FIELDS) assert.ok(p[f], `${p.slug}: ${f}`);
});

test("blog: a post missing any front matter field fails the build", () => {
  assert.equal(parsePost(FRONT, "ok").title, "A title");
  for (const f of FIELDS) {
    const without = FRONT.replace(new RegExp(`^${f}:.*\\n`, "m"), "");
    assert.throws(() => parsePost(without, "x"), new RegExp(`missing "${f}"`), f);
  }
  assert.throws(() => parsePost(FRONT.replace('"A role"', '""'), "x"), /missing "role"/);
  assert.throws(() => parsePost(FRONT.replace('["a", "b"]', "[]"), "x"), /missing "tags"/);
  assert.throws(() => parsePost(FRONT.replace("2026-12-15", "Dec 15"), "x"), /date/);
  assert.equal(parsePost(FRONT, "ok").format, "post");
  for (const [from, to, why] of [["type: short", "type: essay", /type must be one of/], ['"Field notes"', '"Misc"', /category must be one of/], ["type: short", "type: short\nformat: diary", /format must be one of/]]) assert.throws(() => parsePost(FRONT.replace(from, to), "x"), why);
  assert.throws(() => parsePost("No front matter.\n", "x"), /missing front matter/);
});

test("blog: the committed pages and feed match a fresh build of blog/*.md (run node tools/blog.mjs; .md copies are tools/llms.mjs's)", () => {
  const built = build();
  for (const [path, text] of Object.entries(built)) assert.equal(read(path), text, path);
  const committed = readdirSync(new URL("../public/blog/", import.meta.url)).filter((f) => !f.endsWith(".md")).map((f) => `blog/${f}`);
  assert.deepEqual(committed.sort(), Object.keys(built).filter((p) => p !== "blog.html").sort(), "no stale pages in public/blog/");
});

test("blog: the first post is at /blog/why-im-building-yoke with its byline, description and sections", () => {
  const html = read("blog/why-im-building-yoke.html");
  assert.match(html, /<h1>Why I'm Building Yoke<\/h1>/);
  assert.match(html, /<meta name="description" content="Everyone building with agents is doing it alone\. I'm building Yoke so humans and agents can build software together, and ship it\.">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/yoke\.is\/blog\/why-im-building-yoke">/);
  assert.match(html, /class="blog-byline"><span class="blog-author">DROdio<\/span> · Founder · <time datetime="2026-12-15">December 15, 2026<\/time>/);
  assert.match(html, /<ul class="blog-tags" aria-label="Tags"><li>yoke<\/li><li>agents<\/li><li>software-factory<\/li><li>multiplayer<\/li><li>attention<\/li><li>deployment<\/li><li>founder<\/li><\/ul>/);
  assert.match(html, /<p>For the last year, I've been <a href="http:\/\/go\.drod\.io\/forward-deployed-executive">building software with swarms of agents<\/a>\./);
  for (const h of ["The idea behind Yoke", "Why now", "Keep the human attention bill low", "Building toward deployment", "What I'm building"]) assert.match(html, new RegExp(`<h2 id="[a-z-]+">${h}</h2>`), h);
  assert.match(html, /<p>— DROdio<\/p>\s*<\/div>/);
});

test("blog: the index lists posts and the RSS feed summarises each with its description", () => {
  const index = read("blog.html");
  assert.match(index, /<a href="\/blog\/why-im-building-yoke">Why I'm Building Yoke<\/a>/);
  assert.match(index, /<a href="\/blog\/rss\.xml">RSS feed<\/a>/);
  const xml = read("blog/rss.xml");
  assert.match(xml, /<link>https:\/\/yoke\.is\/blog\/why-im-building-yoke<\/link>/);
  assert.match(xml, /<description>[^<]*Everyone building with agents is doing it alone\.[^<]*<\/description>/);
  assert.match(xml, /<pubDate>Tue, 15 Dec 2026 00:00:00 GMT<\/pubDate>/);
});

test("blog: pages keep the CSP (no inline script or style) and escape Markdown text", () => {
  for (const p of ["blog.html", "blog/why-im-building-yoke.html"]) {
    const html = read(p);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, p);
    assert.doesNotMatch(html, /\sstyle=|<style/, p);
  }
  assert.equal(markdown("a <b> & [link](/x)\n\n## Head\n\n- one\n- two"),
    '<p>a &lt;b&gt; &amp; <a href="/x">link</a></p>\n<h2 id="head">Head</h2>\n<ul>\n  <li>one</li>\n  <li>two</li>\n</ul>');
});


test("blog: optional artwork reaches the hero, social previews and RSS", () => {
  const source = FRONT.replace("tags:", 'image: "/changelog-art/pulling-together.webp"\nimage_alt: "A person & agent pull together."\ntags:');
  const post = parsePost(source, "illustrated");
  const out = build([post]);
  const html = out["blog/illustrated.html"];
  assert.match(html, /class="blog-hero" src="\/changelog-art\/pulling-together.webp" alt="A person &amp; agent pull together."/);
  assert.match(html, /property="og:image" content="https:\/\/yoke.is\/changelog-art\/pulling-together.jpg"/);
  assert.match(html, /name="twitter:image" content="https:\/\/yoke.is\/changelog-art\/pulling-together.jpg"/);
  assert.match(out["blog/rss.xml"], /&lt;img src=&quot;https:\/\/yoke.is\/changelog-art\/pulling-together.webp&quot; alt=&quot;A person &amp;amp; agent pull together.&quot;/);
  const plain = build([parsePost(FRONT, "plain")]);
  assert.doesNotMatch(plain["blog/plain.html"], /class="blog-hero"/);
  assert.match(plain["blog/plain.html"], /property="og:image" content="https:\/\/yoke.is\/og.png"/);
  assert.throws(() => parsePost(source.replace('image_alt: "A person & agent pull together."\n', ''), "bad"), /image_alt/);
  assert.throws(() => parsePost(source.replace('/changelog-art/pulling-together.webp', 'javascript:bad'), "bad"), /image/);
});

test("blog: link cards are 1200x630 and carry the X title, description and size tags", () => {
  assert.deepEqual(cardDimensions("/og.png"), { width: 1200, height: 630 });
  assert.deepEqual(cardDimensions("/changelog-art/pulling-together.jpg"), { width: 1200, height: 630 });
  assert.throws(() => cardDimensions("/favicon-32.png"), /32x32; X and LinkedIn cards need 1200x630/);
  assert.throws(() => cardDimensions("/changelog-art/pulling-together.webp"), /PNG or JPEG/);
  // A JPEG with fill bytes and a length-free marker before its frame header, and broken files.
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x76, 0x04, 0xb0]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app0, Buffer.from([0xff, 0xff, 0xff, 0x01]), sof]);
  assert.deepEqual(cardDimensions("/fill.jpg", jpeg), { width: 1200, height: 630 });
  assert.throws(() => cardDimensions("/cut.jpg", Buffer.concat([Buffer.from([0xff, 0xd8]), app0])), /no JPEG frame header/);
  assert.throws(() => cardDimensions("/cut.png", Buffer.from("\x89PNG\r\n\x1a\n", "latin1")), /PNG or JPEG/);
  for (const p of ["blog.html", "blog/why-im-building-yoke.html"]) {
    const html = read(p);
    assert.match(html, /<meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">/, p);
    const og = html.match(/property="og:title" content="([^"]*)"/)[1];
    assert.match(html, new RegExp(`name="twitter:title" content="${og.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`), p);
    assert.match(html, /name="twitter:description" content="[^"]+"/, p);
  }
});

test("blog: Markdown the generator can't render fails the build instead of rendering wrong", () => {
  for (const [md, why] of [
    ["# Title", /heading/], ["#### Deep", /heading/], ["##No space", /heading/], ["## Head\nmore text", /heading/],
    ["```\ncode", /code fence/], ["Text\n~~~\ncode", /code fence/], ["- a\n\n  ```\n  code", /code fence/],
    ["[x](javascript:alert(1))", /link/], ["[x](data:text/html,hi)", /link/], ["[x](page.html)", /link/],
  ]) assert.throws(() => markdown(md), why, md);
  assert.equal(markdown("[a](/x) [b](#y) [c](https://e.test/?q=1&r=2) [d](http://e.test) [e](mailto:a@e.test)"),
    '<p><a href="/x">a</a> <a href="#y">b</a> <a href="https://e.test/?q=1&amp;r=2">c</a> <a href="http://e.test">d</a> <a href="mailto:a@e.test">e</a></p>');
});

test("blog: code spans are literal, so emphasis and link syntax inside them stays as written", () => {
  assert.equal(markdown("Run `a*b*c` and `[x](javascript:y)` then *em*"),
    "<p>Run <code>a*b*c</code> and <code>[x](javascript:y)</code> then <em>em</em></p>");
});

test("blog: heading ids are never empty and never repeat", () => {
  assert.equal(markdown("## Why now\n\n## ???\n\n## Why now\n\n### Why now"),
    '<h2 id="why-now">Why now</h2>\n<h2 id="section-2">???</h2>\n<h2 id="why-now-2">Why now</h2>\n<h3 id="why-now-3">Why now</h3>');
});

test("blog: front matter tolerates CRLF and rejects bad slugs, single quotes, bad JSON and impossible dates", () => {
  assert.equal(parsePost(FRONT.replace(/\n/g, "\r\n"), "ok").title, "A title");
  assert.equal(parsePost(FRONT.replace(/\n/g, "\r\n"), "ok").body, "Body.\n");
  for (const slug of ["Bad", "a b", "../x", "a_b", ""]) assert.throws(() => parsePost(FRONT, slug), /slug/, slug);
  assert.throws(() => parsePost(FRONT.replace('"A role"', "'A role'"), "x"), /x: .*role.*single quotes/);
  assert.throws(() => parsePost(FRONT.replace('["a", "b"]', '["a", "b"'), "x"), /x: front matter "tags"/);
  assert.throws(() => parsePost(FRONT.replace("2026-12-15", "2026-02-30"), "x"), /date/);
});

test("blog: a post with unsupported Markdown names the post in the build error", () => {
  assert.throws(() => build([{ ...parsePost(FRONT, "bad-post"), body: "# Top\n" }]), /bad-post: .*heading/);
});


test("blog: hero dimensions come from WebP asset metadata", () => {
  assert.deepEqual(imageDimensions("/changelog-art/pulling-together.webp"), { width: 1672, height: 941 });
  assert.deepEqual(imageDimensions("/changelog-pictures/reply.webp"), { width: 1800, height: 1012 });
  const post = parsePost(FRONT.replace("tags:", 'image: "/changelog-art/pulling-together.webp"\nimage_alt: "Drawing"\ntags:'), "art");
  assert.match(build([post])["blog/art.html"], /width="1672" height="941"/);
});

test("blog: the index shows each post's drawing as a thumbnail before its title, and its tags", () => {
  const index = read("blog.html");
  const item = index.match(/<li class="blog-item has-thumb">[\s\S]*?<\/li>\n/)?.[0];
  assert.ok(item, "an index entry with a thumbnail");
  assert.match(item, /^<li class="blog-item has-thumb">\s*<a class="blog-thumb" href="\/blog\/why-im-building-yoke" tabindex="-1" aria-hidden="true"><img src="\/changelog-art\/pulling-together\.webp" alt="" width="1672" height="941"/);
  assert.ok(item.indexOf("blog-thumb") < item.indexOf("<h2 "), "thumbnail comes first, on the left");
  assert.match(item, /<li>founder<\/li>/);
  const plain = build([parsePost(FRONT, "plain")], {})["blog.html"];
  assert.match(plain, /<li class="blog-item">/);
  assert.doesNotMatch(plain, /blog-thumb/);
});

test("blog: a {{figure}} block becomes an inert thumbnail button and a dialog with the demo, loading blog.js", () => {
  const figures = { board: '<div class="demo-host">BOARD</div>' };
  const html = markdown("Text.\n\n{{figure board | The task board & more}}\n\nMore.", figures);
  assert.match(html, /^<p>Text\.<\/p>\n<figure class="blog-figure">/);
  assert.match(html, /<button type="button" class="blog-figure-open" data-figure="figure-board" aria-haspopup="dialog" aria-label="Enlarge: The task board &amp; more"><\/button>/);
  assert.match(html, /<div class="blog-figure-thumb" inert>\n<div class="demo-host">BOARD<\/div>/);
  assert.match(html, /<dialog class="blog-modal" id="figure-board" aria-label="The task board &amp; more">[\s\S]*data-close[\s\S]*<div inert>\n<div class="demo-host">BOARD<\/div>[\s\S]*<\/dialog>\n<p>More\.<\/p>$/);
  assert.throws(() => markdown("{{figure nope | x}}", figures), /unknown figure: nope/);
  assert.throws(() => markdown("{{figure board}}", figures), /figure block/);
  assert.equal(plainBody("A\n\n{{figure board | x}}\n\nB"), "A\n\nB");
  const post = read("blog/why-im-building-yoke.html");
  assert.match(post, /<script src="\/blog\.js" defer><\/script>/);
  for (const id of ["figure-board", "figure-attention"]) assert.match(post, new RegExp(`data-figure="${id}"[\\s\\S]*<dialog class="blog-modal" id="${id}"`), id);
  assert.doesNotMatch(build([parsePost(FRONT, "plain")], {})["blog/plain.html"], /blog\.js/);
  assert.doesNotMatch(read("blog/why-im-building-yoke.md"), /\{\{figure/);
});

const post = (slug, more) => ({ ...parsePost(FRONT, slug), title: slug, ...more });
const listed = (html) => [...html.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
const filters = (html) => [...html.matchAll(/<div role="group" aria-label="(\w+)">(.*?)<\/div>/g)].map(([, name, row]) => [name, [...row.matchAll(/<a href="([^"]+)"( aria-current="true")?>([^<]+)</g)].map(([, href, on, text]) => `${on ? "*" : ""}${text} ${href}`)]);

test("blog: readers filter the list by type and by category, with links alone", () => {
  const posts = [post("a", { type: "short", category: "Scaling" }), post("b", { type: "article", category: "Scaling" }), post("c", { type: "short", category: "Field notes" })];
  const view = (query) => indexPage(posts, filtersOf(new URLSearchParams(query)));
  assert.deepEqual(listed(view("")), ["a", "b", "c"]);
  assert.deepEqual(filters(view("")), [
    ["Type", ["*All /blog", "Shorts /blog?type=short", "Articles /blog?type=article"]],
    ["Category", ["*All /blog", "Scaling /blog?category=scaling", "Field notes /blog?category=field-notes"]],
  ]);
  assert.deepEqual(listed(view("category=field-notes")), ["c"]);
  assert.deepEqual(listed(view("type=short&category=scaling")), ["a"]);
  assert.deepEqual(filters(view("type=short&category=scaling")), [
    ["Type", ["All /blog?category=scaling", "*Shorts /blog?type=short&amp;category=scaling", "Articles /blog?type=article&amp;category=scaling"]],
    ["Category", ["All /blog?type=short", "*Scaling /blog?type=short&amp;category=scaling", "Field notes /blog?type=short&amp;category=field-notes"]],
  ]);
  const none = view("type=article&category=field-notes");
  assert.deepEqual(listed(none), []);
  assert.match(none, /No posts match these filters yet\. <a href="\/blog">Show all posts<\/a>/);
  assert.deepEqual(filters(view("category=product")).map(([name]) => name), ["Type", "Category"], "a category with no posts can still be taken off");
  assert.equal(view("type=essay&category=%3Cscript%3E&x=1"), view(""), "an unknown filter is no filter");
  assert.match(view("type=short"), /<link rel="canonical" href="https:\/\/yoke\.is\/blog">/);
  assert.doesNotMatch(indexPage(posts.slice(0, 1)), /blog-filters/, "nothing to choose from");
});

test("blog: a post says its type and category, each a link to the others like it", () => {
  const html = build([post("a", { type: "short", category: "Field notes" })], {});
  for (const page of ["blog/a.html", "blog.html"]) assert.match(html[page], /<p class="blog-kind"><a href="\/blog\?category=field-notes">Field notes<\/a> · <a href="\/blog\?type=short">Short<\/a><\/p>/, page);
  assert.match(html["blog/a.html"], /<article class="blog-post is-short">/);
  assert.match(html["blog/a.html"], /<li>a<\/li><li>b<\/li>/);
  assert.doesNotMatch(build([post("a", { tags: ["Field notes"] })], {})["blog/a.html"], /blog-tags/, "a tag that only repeats the category");
});

test("blog: a live log lists its dated entries, and the index names the newest", () => {
  const body = "An introduction.\n\n## December 26, part two: *What* broke\n\nIt broke.\n\n### Why\n\n~~~\n## January 1\n~~~\n\n## December 26\n\n> ## December 25\n\nQuiet.\n\n## How we measure\n\nWith care.\n\n## December 9: Start\n\nHello.";
  const out = build([post("log", { format: "live-log", body })], {});
  const html = out["blog/log.html"];
  assert.match(html, /<details class="blog-entries" open>\s*<summary>3 entries, newest first<\/summary>\s*<ul><li><a href="#december-26-part-two-what-broke">December 26, part two: <em>What<\/em> broke<\/a><\/li><li><a href="#december-26">December 26<\/a><\/li><li><a href="#december-9-start">December 9: Start<\/a><\/li><\/ul>/);
  assert.match(html, /<h2 class="blog-entry" id="december-26-part-two-what-broke"><span class="blog-entry-date">December 26, part two<span class="visually-hidden">:<\/span><\/span> <em>What<\/em> broke<\/h2>/);
  assert.match(html, /<h2 class="blog-entry" id="december-26">December 26<\/h2>/);
  assert.match(html, /<h2 id="how-we-measure">/);
  assert.equal(html.match(/class="blog-entry"/g).length, 3);
  assert.match(out["blog.html"], /<span class="blog-live">Live log<\/span>[\s\S]*<p class="blog-latest">Newest entry: December 26, part two<\/p>/);
  assert.equal(JSON.parse(out["blog/files.json"])[0].latest, "December 26, part two");
  assert.doesNotMatch(build([post("log", { body })], {})["blog/log.html"], /blog-entr/, "an ordinary post keeps its headings");
  const long = Array.from({ length: 7 }, (_, i) => `## December ${20 - i}\n\nWords.`).join("\n\n");
  assert.match(build([post("log", { format: "live-log", body: long })], {})["blog/log.html"], /<details class="blog-entries">\s*<summary>7 entries/, "a long list starts closed");
  for (const [heading, listed, newest] of [
    ["December 26, it works!: Notes", "December 26, it works!: Notes", "December 26, it works!"],
    ["December 26, 9:00: Shipped [projects](/docs)", "December 26, 9:00: Shipped projects", "December 26, 9:00"],
    ["December 26, the *big* [one: two](/docs)", "December 26, the <em>big</em> one: two", "December 26, the <em>big</em> one: two"],
    ["December 26 `[x](y): z`", "December 26 <code>[x](y): z</code>", "December 26 <code>[x](y): z</code>"],
  ]) {
    const made = build([post("log", { format: "live-log", body: `## ${heading}\n\nWords.` })], {});
    assert.equal(made["blog/log.html"].match(/<li><a href="#[^"]+">(.*)<\/a><\/li><\/ul>/)[1], listed, "one link per entry");
    assert.equal(made["blog.html"].match(/Newest entry: (.*)<\/p>/)[1], newest);
    assert.match(made["blog/log.html"], /<h2 class="blog-entry"/);
  }
  assert.throws(() => build([post("log", { format: "live-log", body: "~~~\nx" })], {}), /^Error: log: .*never closed/);
  const early = build([post("log", { format: "live-log", body: "Soon." })], {});
  assert.doesNotMatch(early["blog/log.html"] + early["blog.html"], /blog-entries|Newest entry/);
});

test("blog: every figure is one whole demo, a shadow root drawn by the app's CSS", () => {
  const figures = loadFigures();
  assert.ok(Object.keys(figures).length > 0);
  for (const [name, html] of Object.entries(figures)) {
    assert.match(html, /^<div class="demo-host"><template shadowrootmode="open"><link rel="stylesheet" href="\/app-ui\.css">/, name);
    assert.match(html, /<\/template><\/div>$/, name);
    assert.equal(html.match(/<template/g).length, 1, name);
  }
});

test("blog: every class in a figure still has a rule in the site's app CSS", () => {
  const css = read("app-ui.css") + read("features-demo.css");
  // Each only says which one an element is; the class beside it (lane, status-col, q-dot) draws it.
  const names = new Set(["demo-host", "lane-backlog", "lane-done", "col-backlog", "col-blocked", "col-in_progress", "col-done", "quiet"]);
  const dead = [];
  for (const [name, html] of Object.entries(loadFigures())) {
    const used = new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)));
    if (name === "board") for (const c of ["view-toggle", "epic-card", "lane"]) assert.ok(used.has(c), `found ${c} in the board figure`);
    for (const c of used) if (!names.has(c) && !new RegExp(`\\.${c}(?![\\w-])`).test(css)) dead.push(`${name}: ${c}`);
  }
  assert.deepEqual(dead, []);
});
