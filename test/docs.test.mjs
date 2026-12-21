// Run: node --test test/*.test.mjs — structure contract for yoke.is/docs and its level slider.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import vm from "node:vm";

const pub = new URL("../public/", import.meta.url);
const read = (p) => readFile(new URL(p, pub), "utf8");
const js = await read("docs.js");
const css = await read("docs.css");

const levelIds = [...js.matchAll(/\{ id: "(\w+)", label:/g)].map((m) => m[1]);
const overview = await read("docs.html");
const nav = overview.match(/<nav class="docs-nav"[\s\S]*?<\/nav>/)[0];
const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
const pages = await Promise.all(hrefs.map(async (href) => {
  const file = href === "/docs" ? "docs.html" : href.slice(1) + ".html";
  return { href, file, html: await read(file) };
}));

test("levels: three, lowest first, each with a CSS rule that hides the others", () => {
  assert.deepEqual(levelIds, ["novice", "builder", "engineer"]);
  for (const id of levelIds) {
    assert.ok(css.includes(`[data-doclevel="${id}"] .doc-level:not([data-level~="${id}"])`), id);
  }
});

test("nav: lists every docs page, and every page file is in the nav", async () => {
  assert.equal(hrefs[0], "/docs");
  const files = (await readdir(new URL("docs/", pub))).filter((f) => f.endsWith(".html")).sort();
  assert.deepEqual(hrefs.slice(1).map((h) => h.replace("/docs/", "") + ".html").sort(), files);
});

for (const { href, file, html } of pages) {
  test(`${file}: shell, nav, slider, and every level present`, () => {
    assert.match(html, /^<!DOCTYPE html>\n<html lang="en" data-doclevel="novice">/, "no-JS default is the lowest level");
    assert.ok(html.includes('<link rel="stylesheet" href="/docs.css">'));
    assert.ok(html.includes('<script src="/docs.js"></script>'), "not deferred: the level applies before paint");
    assert.ok(html.includes('<div class="level" data-level-picker hidden></div>'));
    assert.ok(html.includes(`<link rel="canonical" href="https://yoke.is${href}">`));
    const pageNav = html.match(/<nav class="docs-nav"[\s\S]*?<\/nav>/)[0];
    assert.equal(pageNav.replace(/ aria-current="page"/, ""), nav.replace(/ aria-current="page"/, ""), "same nav everywhere");
    assert.deepEqual([...pageNav.matchAll(/href="([^"]+)" aria-current="page"/g)].map((m) => m[1]), [href]);
    assert.doesNotMatch(html, /<script>|<style|\sstyle="|\son[a-z]+="/, "CSP is 'self' only: no inline script or style");

    const blocks = [...html.matchAll(/<div class="doc-level" data-level="([\w ]+)">([\s\S]*?)<\/div>/g)];
    assert.ok(blocks.length > 0);
    for (const [, levels, inner] of blocks) {
      for (const l of levels.split(" ")) assert.ok(levelIds.includes(l), `unknown level ${l}`);
      assert.doesNotMatch(inner, /<div|<h[1-3]/, "headings stay outside level blocks so anchors always resolve");
    }
    const covered = new Set(blocks.flatMap(([, levels]) => levels.split(" ")));
    assert.deepEqual([...covered].sort(), [...levelIds].sort(), "page has text for every level");
    const opens = (html.match(/<div class="doc-level"/g) || []).length;
    assert.equal(opens, blocks.length, "every level block parsed (no nested divs)");
  });

  // Each paragraph is one long line, and git conflicts on edits to touching lines, so two
  // paragraphs or list items edited side by side by two branches couldn't merge. A blank line
  // between them keeps an unchanged line in between.
  test(`${file}: a blank line between neighbouring paragraphs and list items`, () => {
    const article = html.slice(html.indexOf("<article"), html.indexOf("</article>")).split("\n");
    const block = /^\s*<(p|li)\b/;
    article.forEach((line, i) => {
      if (i && block.test(line) && block.test(article[i - 1])) assert.fail(`line ${i} of the article follows another paragraph with no blank line: ${line.trim().slice(0, 80)}`);
    });
  });

  // Rooms already send chat through Yoke's relay, and a hosted option and remote machines are coming:
  // describe what happens today, without promising it forever.
  test(`${file}: no forever-promises about where data lives`, () => {
    const text = html.replace(/<[^>]+>/g, "");
    for (const promise of [/never leaves/i, /not on a Yoke server/i, /no (Yoke )?server/i, /no account/i,
      /local-first/i, /account is only needed/i, /You only sign in/i, /sends nothing to any server/i]) {
      assert.doesNotMatch(text, promise);
    }
  });
}

// docs.js run against a tiny DOM stand-in: the stored level is applied to <html> before the page renders.
function runDocsJs(storage) {
  const attrs = {};
  const listeners = {};
  const window = { localStorage: storage, addEventListener: (t, f) => { listeners[t] = f; } };
  const document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; } },
    addEventListener: () => {},
    querySelector: () => null,
  };
  vm.runInNewContext(js, { window, document, setTimeout, clearTimeout });
  return { attrs, listeners };
}
const store = (init) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
};

test("docs.js: applies the stored level at load; unknown or missing falls back to the lowest", () => {
  assert.equal(runDocsJs(store({ "yoke-docs-level": "engineer" })).attrs["data-doclevel"], "engineer");
  assert.equal(runDocsJs(store({ "yoke-docs-level": "wizard" })).attrs["data-doclevel"], "novice");
  assert.equal(runDocsJs(store({})).attrs["data-doclevel"], "novice");
  const throwing = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("SecurityError"); } };
  assert.equal(runDocsJs(throwing).attrs["data-doclevel"], "novice", "blocked storage must not break the page");
});

test("docs.js: a level chosen in another tab is followed", () => {
  const { attrs, listeners } = runDocsJs(store({}));
  listeners.storage({ key: "yoke-docs-level", newValue: "builder" });
  assert.equal(attrs["data-doclevel"], "builder");
  listeners.storage({ key: "yoke-docs-level", newValue: "nope" });
  assert.equal(attrs["data-doclevel"], "builder");
});

test("headers: docs HTML is no-transform like the home page", async () => {
  const headers = await read("_headers");
  assert.match(headers, /^\/docs\n  Cache-Control: [^\n]*no-transform/m);
  assert.match(headers, /^\/docs\/\*\n  Cache-Control: [^\n]*no-transform/m);
});

test("home page links to the docs", async () => {
  assert.match(await read("index.html"), /<a href="\/docs"[^>]*>Docs<\/a>/);
});

// A feature named only in the shortcuts table never reaches someone reading their own level.
test("every reader level explains steering, ⌘⇧2 and Add agent's Model and Effort", async () => {
  const levelText = (html, section, level) => {
    const start = html.indexOf(`<h2 id="${section}">`);
    const end = html.indexOf("<h2 ", start + 1);
    const part = html.slice(start, end === -1 ? undefined : end);
    return [...part.matchAll(/<div class="doc-level" data-level="([\w ]+)">([\s\S]*?)<\/div>/g)]
      .filter(([, levels]) => levels.split(" ").includes(level))
      .map(([, , inner]) => inner)
      .join("\n");
  };
  const chat = await read("docs/chat-and-board.html");
  const agents = await read("docs/agents.html");
  for (const level of levelIds) {
    const c = levelText(chat, "chat", level);
    assert.match(c, /<kbd>⌥↩<\/kbd>/, `chat, ${level}: steering`);
    assert.match(c, /<kbd>⌘⇧2<\/kbd>/, `chat, ${level}: screenshot from any app`);
    const a = levelText(agents, "add", level);
    assert.match(a, /Model/, `agents, ${level}: Model`);
    assert.match(a, /Effort|--effort/, `agents, ${level}: Effort`);
  }
});
