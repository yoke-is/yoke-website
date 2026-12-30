import { CHAPTERS } from "../tools/handbook.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { absoluteLinks, blogPages, build, docsNavPaths, escapeText, find, indexLink, isSkipped, parse, plain, toMarkdown } from "../tools/llms.mjs";
import { loadPosts } from "../tools/blog.mjs";

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), "utf8");
const built = build();
const mdOf = (html) => toMarkdown(parse(`<main>${html}</main>`).children[0], "/p");

test("llms: the committed llms.txt, llms-full.txt and Markdown pages match a fresh build (run node tools/llms.mjs)", () => {
  for (const [path, text] of Object.entries(built)) assert.equal(read(path), text, path);
});

test("llms: llms.txt follows llmstxt.org and links a Markdown copy of every docs page, /features, every Handbook chapter and every blog post", () => {
  const txt = built["llms.txt"];
  assert.match(txt, /^# Yoke\n\n> [^\n]+\n\n[^\n]+\n\n## Docs\n\n/);
  const docsNav = [...read("docs.html").match(/<nav class="docs-nav"[\s\S]*?<\/nav>/)[0].matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const expected = [...docsNav, "/features", ...CHAPTERS.map((slug) => `/handbook/${slug}`), ...loadPosts().map((p) => `/blog/${p.slug}`)];
  const linked = [...txt.matchAll(/^- \[[^\]]+\]\(https:\/\/yoke\.is(\/[^)]*)\.md\): \S/gm)].map((m) => m[1]);
  assert.deepEqual(linked, expected);
  for (const p of expected) assert.ok(built[`${p.slice(1)}.md`], `${p}.md is built`);
  assert.match(txt, /\n## Optional\n/);
  assert.match(txt, /\(https:\/\/yoke\.is\/llms-full\.txt\)/);
});

test("llms: llms-full.txt carries the full text of every linked page", () => {
  const full = built["llms-full.txt"];
  for (const [path, text] of Object.entries(built)) if (path.endsWith(".md")) assert.ok(full.includes(text), path);
});

test("llms: the docs Markdown carries every level's intro", () => {
  assert.match(built["docs/install.md"], /\*For newcomers:\*[\s\S]*\*For builders:\*[\s\S]*\*For engineers:\*/);
});

test("llms: /features keeps its copy and leaves out the demos' made-up app content", () => {
  const md = built["features.md"];
  assert.match(md, /^# The multiplayer software factory/);
  assert.match(md, /## One Concierge, a team of any agents\n\nTell the Concierge what you want\./);
  assert.doesNotMatch(md, /Raise the crawl rate|Also cap the boost/);
});

test("llms: the converter renders headings, lists, tables, code, links and skips hidden or decorative markup", () => {
  const html = `<main><h2 id="x">A &amp; B</h2><p>See <a href="/docs#y">docs</a>, <code>a&lt;b</code> and <kbd>⌘K</kbd>.</p>
    <ol><li>One</li><li>Two <strong>bold</strong></li></ol><table><tr><th>K</th><th>V</th></tr><tr><td>a|b</td><td><em>c</em></td></tr></table>
    <pre><code>line 1
line 2</code></pre><div hidden>gone</div><span aria-hidden="true">gone</span><template shadowrootmode="open"><p>gone</p></template>
    <button>gone</button><svg><path d="M0"/></svg><p>Last<br>line</p></main>`;
  assert.equal(toMarkdown(parse(html).children[0], "/p"),
    "## A & B\n\nSee [docs](https://yoke.is/docs#y), `a<b` and `⌘K`.\n\n1. One\n2. Two **bold**\n\n| K | V |\n| --- | --- |\n| a\\|b | *c* |\n\n```\nline 1\nline 2\n```\n\nLast line\n");
});

/** `text` without fenced code blocks and code spans, where a link or an entity is literal code. */
const prose = (text) => text
  .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[`~]*[ \t]*$/gm, "")
  .replace(/(`+)[^\n]*?\1/g, "");

test("llms: the link and entity checks read prose only, not code", () => {
  assert.equal(prose("a\n```js\n[f](/f) &amp;\n```\nb `[k](/k)` ``x`&lt;`` c\n~~~\n&gt;\n~~~\nd"), "a\n\nb   c\n\nd");
  // A lone backtick doesn't hide the lines after it.
  assert.equal(prose("a ` b\n[x](/x)"), "a ` b\n[x](/x)");
});

test("llms: generated Markdown has only absolute links, escaped angle brackets, and no stray entities", () => {
  for (const [path, text] of Object.entries(built)) {
    // Code keeps its links and entities as written; the converter's decoding inside code has its own test above.
    const words = prose(text);
    assert.doesNotMatch(words, /\](?!\((?:https?:|mailto:))\(/, `${path}: relative link`);
    assert.doesNotMatch(words, /&[a-z]+;/i, `${path}: undecoded entity`);
  }
  assert.match(built["docs/agents.md"], /"\\<name>'s agent"/);
  const md = mdOf;
  assert.equal(md("<p>Forget &lt;name&gt;? <em>now </em>then</p>"), "Forget \\<name>? *now* then\n");
  assert.throws(() => md("<p>a &mdash; b</p>"), /add &mdash; to ENTITIES/);
  assert.throws(() => md('<div class="doc-level" data-level="expert"><p>x</p></div>'), /unknown docs level/);
  assert.equal(md('<p class="skip-note">kept</p><p class="skip">gone</p>'), "kept\n");
});

test("llms: blog Markdown links become absolute, but code and protocol-relative links stay as written", () => {
  assert.equal(absoluteLinks("[d](/docs/x) [f](#a) ![i](/i.png) [c](//cdn.x/y) `[k](/k)`\n```\n[f](/f)\n```", "/blog/p"),
    "[d](https://yoke.is/docs/x) [f](https://yoke.is/blog/p#a) ![i](https://yoke.is/i.png) [c](//cdn.x/y) `[k](/k)`\n```\n[f](/f)\n```");
  const md = mdOf;
  assert.throws(() => md('<div class="doc-level" data-level="constructor"><p>x</p></div>'), /unknown docs level/);
  assert.throws(() => md('<div class="doc-level"><p>x</p></div>'), /needs data-level/);
  assert.equal(md('<p>ok</p><button title="Wait&hellip;">x</button><div class="doc-level-note">kept</div>'), "ok\n\nkept\n");
});


test("llms: the parser closes implied </p> and </li>, and refuses unbalanced markup", () => {
  assert.equal(mdOf("<ul><li>a<li>b</ul><p>x<p>y<div>z</div>"), "- a\n- b\n\nx\n\ny\n\nz\n");
  assert.equal(mdOf("<dl><dt>T<dd>D</dl>"), "**T**\n\nD\n");
  assert.throws(() => mdOf("<p>a</div>"), /stray <\/div>/);
  assert.throws(() => mdOf("<div><span>a</div>"), /<span> is not closed before <\/div>/);
  assert.throws(() => parse("<div><p>a"), /<div> is not closed/);
});

test("llms: a link around block content keeps its href", () => {
  assert.equal(mdOf('<a href="/docs/x"><h3>Title</h3><p>Desc</p></a>'), "### [Title](https://yoke.is/docs/x)\n\nDesc\n");
});

test("llms: code containing backticks gets a longer fence", () => {
  assert.equal(mdOf("<p><code>a`b</code> <kbd>`</kbd> <code>x``y</code></p>"), "``a`b`` `` ` `` ```x``y```\n");
});

test("llms: table cells with several blocks keep a space between them", () => {
  assert.equal(mdOf("<table><tr><th>K</th></tr><tr><td><p>a</p><p>b</p></td></tr></table>"), "| K |\n| --- |\n| a b |\n");
});

test("llms: figure captions and image alt text are kept; demo figures and decorative images are not", () => {
  assert.equal(mdOf('<figure><img src="/i.png" alt="A pic"><figcaption>Cap</figcaption></figure><img src="/d.png" alt=""><figure class="demo"><p>fake</p></figure>'),
    "![A pic](https://yoke.is/i.png)\n\nCap\n");
});

test("llms: entity and level edge cases", () => {
  assert.throws(() => mdOf("<p>&#x110000;</p>"), /tools\/llms\.mjs: .*&#x110000;/);
  assert.equal(mdOf('<div class="doc-level" data-level=" novice  builder engineer "><p>x</p></div>'), "*For newcomers, builders and engineers:*\n\nx\n");
  assert.equal(absoluteLinks("~~~\n[f](/f)\n~~~\n``[k](/k)`` [d](/d)", "/blog/p"), "~~~\n[f](/f)\n~~~\n``[k](/k)`` [d](https://yoke.is/d)");
});

// Each block of a page (paragraph, list item, heading, cell) must appear in the Markdown as a run of the same words,
// so a dropped paragraph can't pass because its words happen to occur elsewhere on the page.
const words = (s) => s.toLowerCase().replace(/\]\([^)]*\)/g, "]").match(/[a-z0-9]+/g)?.join(" ") ?? "";
for (const path of [...Object.keys(built).filter((p) => /^(docs|handbook)/.test(p)), "features.md"]) {
  test(`llms: every block of ${path.replace(/\.md$/, ".html")} is in its Markdown copy`, () => {
    const md = ` ${words(built[path])} `;
    const page = parse(read(path.replace(/\.md$/, ".html")));
    const main = find(page, (n) => n.attrs.class?.split(/\s+/).includes("docs-prose")) ?? find(page, (n) => n.tag === "main");
    const missing = [];
    (function walk(n) {
      for (const c of n.children ?? []) {
        if (!c.tag || isSkipped(c)) continue;
        if (/^(p|li|h[1-4]|td|th|dt|dd|summary|figcaption)$/.test(c.tag)) {
          const text = words(plain(c));
          if (text && !md.includes(` ${text} `)) missing.push(text);
        } else walk(c);
      }
    })(main);
    assert.deepEqual(missing, []);
  });
}

test("llms: a Handbook chapter's copy opens with its title and summary", () => {
  for (const slug of CHAPTERS) {
    const thesis = read(`handbook/${slug}.html`).match(/<p class="thesis">([^<]+)<\/p>/)[1];
    assert.ok(built[`handbook/${slug}.md`].split("\n\n")[1] === thesis, `${slug}: ${thesis}`);
  }
});

test("llms: prose that looks like Markdown stays literal text", () => {
  assert.equal(mdOf("<p>2*3*4, _em_ and snake_case</p>"), "2\\*3\\*4, \\_em\\_ and snake_case\n");
  assert.equal(mdOf("<p># not a heading</p><p>&gt; not a quote</p><p>#hashtag</p>"), "\\# not a heading\n\n\\> not a quote\n\n#hashtag\n");
  assert.equal(mdOf("<p>- not</p><p>+ a</p><p>1. list</p><p>2) either</p>"), "\\- not\n\n\\+ a\n\n1\\. list\n\n2\\) either\n");
  assert.equal(mdOf("<h2>Use [x] _now_</h2><ul><li># one</li></ul><table><tr><td>a|b*c</td></tr></table>"),
    "## Use \\[x\\] \\_now\\_\n\n- \\# one\n\n| a\\|b\\*c |\n| --- |\n");
  assert.equal(mdOf("<p>[not] a link, `not` code, back\\slash</p>"), "\\[not\\] a link, \\`not\\` code, back\\\\slash\n");
  assert.equal(mdOf("<p><code>a*b_c</code> <em>x*y</em></p>"), "`a*b_c` *x\\*y*\n");
});

test("llms: escapeText leaves intraword underscores and plain ampersands alone", () => {
  assert.equal(escapeText("_x x_ __init__ é_ñ a_b"), "\\_x x\\_ \\_\\_init\\_\\_ é_ñ a_b");
  assert.equal(escapeText("A & B, AT&T, &copy; &#169; &#xA9; and ~~gone~~ in ~5 min at ~/x &"),
    "A & B, AT&T, \\&copy; \\&#169; \\&#xA9; and \\~\\~gone\\~\\~ in ~5 min at ~/x &");
  assert.equal(mdOf("<p>* item</p>"), "\\* item\n");
});

test("llms: titles and descriptions in llms.txt are escaped", () => {
  assert.equal(indexLink({ title: "Use [x] *now*", path: "/blog/a", description: "snake_case & `ticks`" }),
    "- [Use \\[x\\] \\*now\\*](https://yoke.is/blog/a.md): snake_case & \\`ticks\\`");
});

test("llms: an entity the converter can't decode in a link, class or level stops the build; other attributes keep it", () => {
  assert.throws(() => parse(`<a href="/x&bogus;">x</a>`), /add &bogus; to ENTITIES/);
  assert.throws(() => parse(`<div class="doc-level" data-level="novice&bogus;"></div>`), /&bogus;/);
  assert.throws(() => parse(`<img src="/a.png" alt="A &bogus; B">`), /&bogus;/);
  assert.equal(parse(`<svg aria-label="&bogus;"></svg>`).children[0].attrs["aria-label"], "&bogus;");
  assert.equal(parse(`<a href="/a?b=1&amp;c=2">x</a>`).children[0].attrs.href, "/a?b=1&c=2");
});

test("llms: the docs nav may link only docs pages", () => {
  const nav = (links) => `<nav class="docs-nav">${links}</nav>`;
  assert.deepEqual(docsNavPaths(nav(`<a href="/docs">Overview</a><ul><li><a href="/docs/install">Install</a></li></ul>`)), ["/docs", "/docs/install"]);
  assert.throws(() => docsNavPaths(nav(`<a href="/docs">O</a><a href="https://github.com/yoke-is/yoke">GitHub</a>`)), /links "https:\/\/github\.com\/yoke-is\/yoke"; its links are \/docs or \/docs\/<page>/);
  assert.throws(() => docsNavPaths(nav(`<a href="/docs">O</a><a href="/features">F</a>`)), /"\/features"/);
  assert.throws(() => docsNavPaths(nav(`<a>No link</a>`)), /links nowhere/);
  assert.throws(() => docsNavPaths(nav(`<a href="/docs">O</a><a href="/docs">O</a>`)), /links "\/docs" twice/);
  assert.throws(() => docsNavPaths(`<main></main>`), /no docs-nav/);
});

test("llms: absoluteLinks makes reference definitions absolute too, outside code", () => {
  assert.equal(absoluteLinks("See [a][x] and [b].\n\n[x]: /docs/install\n [b]: #why \"Why\"\n[c]: <\/features>\n[d]: //cdn.test/a\n[e]: https://x.test/", "/blog/p"),
    "See [a][x] and [b].\n\n[x]: https://yoke.is/docs/install\n [b]: https://yoke.is/blog/p#why \"Why\"\n[c]: <https://yoke.is/features>\n[d]: //cdn.test/a\n[e]: https://x.test/");
  assert.equal(absoluteLinks("```\n[x]: /keep\n```", "/blog/p"), "```\n[x]: /keep\n```");
  // A footnote's text isn't a link destination.
  assert.equal(absoluteLinks("[^1]: /etc is a folder", "/blog/p"), "[^1]: /etc is a folder");
});

test("llms: each blog post becomes a page with its title, byline, absolute links and source", () => {
  const [page] = blogPages([{ slug: "stub", title: "A *bold* plan", description: "Why_it matters", author: "Dana", role: "Builder", date: "2026-12-01", body: "Read [the docs](/docs) and [why](#why).\n" }]);
  assert.deepEqual([page.path, page.title, page.description], ["/blog/stub", "A *bold* plan", "Why_it matters"]);
  assert.equal(page.markdown, "# A \\*bold\\* plan\n\n*Dana, Builder. 2026-12-01.*\n\nRead [the docs](https://yoke.is/docs) and [why](https://yoke.is/blog/stub#why).\n\nSource: https://yoke.is/blog/stub\n");
});
