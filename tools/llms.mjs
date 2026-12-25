// Builds the site's files for AI assistants (https://llmstxt.org) from its own pages:
// public/llms.txt (an index of links), public/llms-full.txt (all the text in one file), and a Markdown
// copy of each linked page beside its HTML (public/features.md, public/docs.md, public/docs/<page>.md,
// public/handbook/<slug>.md, public/blog/<slug>.md). Run `node tools/llms.mjs` after changing the docs,
// /features, a Handbook chapter or a blog post
// and commit the output; test/llms.test.mjs fails when the committed files differ from a fresh build.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadPosts, plainBody } from "./blog.mjs";
import { CHAPTERS } from "./handbook.mjs";

const SITE = "https://yoke.is";
const ROOT = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(`public/${path}`, ROOT), "utf8");

// ---- A small HTML parser: enough for the site's own hand-written pages. ----
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s, onUnknown = unknownEntity) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== "#") return Object.hasOwn(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : onUnknown(m);
  const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : onUnknown(m);
});
function unknownEntity(m) { throw new Error(`tools/llms.mjs: add ${m} to ENTITIES, or write the character itself`); }

// The attribute names the converter reads: an entity it can't decode in one would change a link, a
// class or a level, so it stops the build, on any element. Other attributes may use any entity.
const READ_ATTRS = new Set(["href", "src", "alt", "class", "data-level"]);
function attrs(src) {
  const out = {};
  for (const m of src.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const name = m[1].toLowerCase();
    out[name] = decode(m[2] ?? m[3] ?? m[4] ?? "", READ_ATTRS.has(name) ? unknownEntity : (e) => e);
  }
  return out;
}

// End tags HTML lets a page leave out, and the opening tags that close them implicitly.
const OPTIONAL_END = new Set(["p", "li", "dt", "dd", "html", "head", "body"]);
const CLOSES_P = new Set(["p", "div", "ul", "ol", "dl", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "table", "blockquote", "section", "article", "main", "figure", "details", "header", "footer", "nav", "aside", "form", "hr"]);
const LIST_ITEM = { li: ["ul", "ol"], dt: ["dl"], dd: ["dl"] };

export function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const closeTo = (i, by) => {
    for (const n of stack.slice(i + 1)) if (!OPTIONAL_END.has(n.tag)) fail(`<${n.tag}> is not closed before ${by}`);
    stack.length = i + 1;
  };
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g)) {
    if (m[0].startsWith("<!--") || m[1]) continue;
    if (!m[3]) { stack[stack.length - 1].children.push({ text: m[0] }); continue; }
    const tag = m[3].toLowerCase();
    if (m[2]) {
      const i = stack.findLastIndex((n) => n.tag === tag);
      if (i <= 0) fail(`stray </${tag}>`);
      closeTo(i, `</${tag}>`);
      stack.length = i;
      continue;
    }
    if (CLOSES_P.has(tag) && stack[stack.length - 1].tag === "p") stack.pop();
    if (LIST_ITEM[tag]) {
      const i = stack.findLastIndex((n) => n.tag === "li" || n.tag === "dt" || n.tag === "dd" || LIST_ITEM[tag].includes(n.tag));
      if (i > 0 && LIST_ITEM[stack[i].tag]) closeTo(i - 1, `<${tag}>`);
    }
    const node = { tag, attrs: attrs(m[4]), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(tag) && !m[4].trimEnd().endsWith("/")) stack.push(node);
  }
  closeTo(0, "the end of the page");
  return root;
}

export function find(node, test) {
  if (node.tag && test(node)) return node;
  for (const c of node.children ?? []) { const f = find(c, test); if (f) return f; }
  return null;
}

// ---- Markdown rendering. ----
const DROP = new Set(["template", "svg", "button", "nav", "header", "footer", "input", "select", "textarea", "form", "noscript"]);
const BLOCK = new Set(["p", "div", "section", "article", "main", "ul", "ol", "li", "h1", "h2", "h3", "h4", "pre", "table", "dl", "dt", "dd", "details", "summary", "blockquote", "hr", "figure", "figcaption"]);
const LEVELS = { novice: "newcomers", builder: "builders", engineer: "engineers" };
// A Handbook chapter's own header holds its title, summary and caption, so it stays.
const skip = (n) => n.tag && ((DROP.has(n.tag) && !(n.tag === "header" && hasClass(n, "opener"))) || "hidden" in n.attrs || n.attrs["aria-hidden"] === "true" || hasClass(n, "demo-host", "hero-demo", "skip", "eyebrow", "folio") || (n.tag === "figure" && hasClass(n, "demo")) || (n.tag === "img" && !n.attrs.alt?.trim()));
export const isSkipped = skip;
// The visible text of a node: what a reader sees, without hidden or decorative parts.
export const plain = (n) => n.text !== undefined ? decode(n.text) : skip(n) ? "" : n.tag === "br" ? " " : BLOCK.has(n.tag) ? ` ${n.children.map(plain).join("")} ` : n.children.map(plain).join("");
const hasClass = (n, ...names) => (n.attrs.class ?? "").split(/\s+/).some((c) => names.includes(c));

function absolute(href, page) {
  if (href.startsWith("#")) return `${SITE}${page}${href}`;
  if (href.startsWith("/")) return `${SITE}${href}`;
  return href;
}

function inline(nodes, page) {
  let out = "";
  for (const n of nodes) {
    if (n.text !== undefined) { out += escapeText(decode(n.text).replace(/\s+/g, " ")); continue; }
    if (skip(n)) continue;
    if (n.tag === "br") { out += " "; continue; }
    if (n.tag === "img") { out += `![${n.attrs.alt.trim().replace(/[[\]]/g, "\\$&")}](${absolute(n.attrs.src ?? "", page)})`; continue; }
    const inner = inline(n.children, page);
    if (n.tag === "a" && n.attrs.href) out += `[${inner.trim()}](${absolute(n.attrs.href, page)})`;
    else if (n.tag === "strong" || n.tag === "b") out += wrap(inner, "**");
    else if (n.tag === "em" || n.tag === "i") out += wrap(inner, "*");
    else if (n.tag === "code" || n.tag === "kbd") out += codeSpan(textOf(n));
    else out += inner;
  }
  return out;
}

// A code span's fence is one backtick longer than the longest run inside it, padded when the code touches it.
function codeSpan(code) {
  const fence = "`".repeat(Math.max(0, ...(code.match(/`+/g) ?? []).map((r) => r.length)) + 1);
  const pad = code.startsWith("`") || code.endsWith("`") ? " " : "";
  return `${fence}${pad}${code}${pad}${fence}`;
}

// Characters that would start Markdown syntax in prose: emphasis, strikethrough, code, links,
// autolinks, escapes, and an & that would read as an entity. A lone ~ (~5 min, ~/.config) and an
// underscore inside a word (snake_case) can't start syntax, so they stay as written.
export const escapeText = (s) => s.replace(/[\\*`[\]<]|~(?=~)|(?<=~)~|&(?=#?\w+;)|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, "\\$&");
// Paragraph text that would open a heading, block quote or list at the start of its line (a leading
// * is already escaped). Blocks are joined with blank lines, so only a block's first line can start one.
const escapeLineStart = (s) => s.replace(/^(#{1,6}|[-+])(?=\s|$)|^>/, "\\$&").replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2");

// Emphasis markers hug the text; surrounding spaces stay outside them.
const wrap = (s, mark) => { const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s; };
const textOf = (n) => n.text !== undefined ? decode(n.text) : n.children.map(textOf).join("");
const fail = (msg) => { throw new Error(`tools/llms.mjs: ${msg}`); };
const isBlock = (n) => n.tag && (BLOCK.has(n.tag) || (n.children ?? []).some(isBlock));
const clean = (s) => s.replace(/[ \t]+/g, " ").trim();

function blocks(nodes, page, out = []) {
  let run = [];
  const flush = () => { const t = escapeLineStart(clean(inline(run, page))); if (t) out.push(t); run = []; };
  for (const n of nodes) {
    if (n.text !== undefined || (!skip(n) && !isBlock(n))) { run.push(n); continue; }
    flush();
    if (skip(n)) continue;
    block(n, page, out);
  }
  flush();
  return out;
}

function block(n, page, out) {
  const t = n.tag;
  if (/^h[1-4]$/.test(t)) { const h = clean(inline(n.children, page)); if (h) out.push(`${"#".repeat(Number(t[1]))} ${h}`); return; }
  if (t === "pre") { out.push("```\n" + textOf(n).replace(/^\n|\n\s*$/g, "") + "\n```"); return; }
  if (t === "hr") return;
  if (t === "a" && n.attrs.href) {
    const inner = blocks(n.children, page);
    const i = inner.findIndex((b) => !b.includes("\n"));
    if (i < 0) fail(`a link around ${inner.length ? "multi-line blocks" : "nothing"}: ${n.attrs.href}`);
    inner[i] = inner[i].replace(/^(#+ |\*)?(.*?)(\*)?$/, (_, pre = "", text, post = "") => `${pre}[${text}](${absolute(n.attrs.href, page)})${post}`);
    out.push(...inner);
    return;
  }
  if (t === "ul" || t === "ol") {
    let i = 0;
    const items = n.children.filter((c) => c.tag === "li").map((li) => {
      const marker = t === "ol" ? `${++i}. ` : "- ";
      const [first = "", ...rest] = blocks(li.children, page).map((b) => b.replace(/^#+ (.*)$/, "**$1**"));
      return marker + [first, ...rest].join("\n\n").replace(/\n/g, `\n${" ".repeat(marker.length)}`).replace(/\n +\n/g, "\n\n");
    });
    if (items.length) out.push(items.join("\n"));
    return;
  }
  if (t === "table") {
    const rows = [];
    (function walk(x) { for (const c of x.children ?? []) { if (c.tag === "tr") rows.push(c.children.filter((d) => d.tag === "td" || d.tag === "th").map((d) => blocks(d.children, page).join(" ").replace(/\|/g, "\\|"))); else walk(c); } })(n);
    if (rows.length) out.push([`| ${rows[0].join(" | ")} |`, `|${rows[0].map(() => " --- ").join("|")}|`, ...rows.slice(1).map((r) => `| ${r.join(" | ")} |`)].join("\n"));
    return;
  }
  if (t === "dt" || t === "summary") { const s = clean(inline(n.children, page)); if (s) out.push(`**${s}**`); return; }
  if (t === "blockquote") { out.push(blocks(n.children, page).map((b) => b.replace(/^/gm, "> ")).join("\n>\n")); return; }
  if (t === "div" && hasClass(n, "doc-level")) {
    const who = (n.attrs["data-level"] ?? "").split(/\s+/).filter(Boolean).map((l) => Object.hasOwn(LEVELS, l) ? LEVELS[l] : fail(`unknown docs level "${l}"`));
    if (!who.length) fail("a doc-level block needs data-level");
    out.push(`*For ${who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : who[0]}:*`);
  }
  blocks(n.children, page, out);
}

export const toMarkdown = (node, page) => blocks(node.children, page).join("\n\n") + "\n";

// ---- The pages. ----
function meta(html, name) {
  const m = html.match(new RegExp(`<meta name="${name}" content="([^"]*)"`));
  return m ? decode(m[1]) : "";
}
const titleOf = (html) => decode(html.match(/<title>([^<]*)<\/title>/)[1]).replace(/ · Yoke( docs| Operating Handbook)?$/, "");

function htmlPage(file, path) {
  const html = read(file);
  const tree = parse(html);
  const body = find(tree, (n) => hasClass(n, "docs-prose")) ?? find(tree, (n) => n.tag === "main");
  if (!body) throw new Error(`${file}: no main content`);
  let md = toMarkdown(body, path);
  if (!/^# /m.test(md)) md = `# ${escapeText(titleOf(html))}\n\n${md}`;
  return { path, title: titleOf(html), description: meta(html, "description"), markdown: `${md}\nSource: ${SITE}${path}\n` };
}

// The docs pages, in the order docs.html's nav lists them. Every nav link must be a docs page: any
// other link there would have no page to convert.
export function docsNavPaths(html) {
  const nav = find(parse(html), (n) => n.tag === "nav" && hasClass(n, "docs-nav")) ?? fail("docs.html has no docs-nav");
  const hrefs = [];
  (function walk(n) { for (const c of n.children ?? []) { if (c.tag === "a") hrefs.push(c.attrs.href); walk(c); } })(nav);
  for (const href of hrefs) if (!/^\/docs(\/[a-z0-9-]+)?$/.test(href ?? "")) fail(`the docs nav links ${href === undefined ? "nowhere" : `"${href}"`}; its links are /docs or /docs/<page>`);
  for (const href of hrefs) if (hrefs.indexOf(href) !== hrefs.lastIndexOf(href)) fail(`the docs nav links "${href}" twice`);
  return hrefs;
}

function docsPages() {
  return docsNavPaths(read("docs.html")).map((href) => htmlPage(href === "/docs" ? "docs.html" : `${href.slice(1)}.html`, href));
}

// Root-relative and #fragment links in a post's Markdown become absolute, inline ones and reference
// definitions ([id]: /path) alike; code is left as written.
export function absoluteLinks(md, page) {
  const abs = (c) => `${SITE}${c === "#" ? `${page}#` : "/"}`;
  return md.split(/(^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\2[`~]*$|(`+)[^`\n][\s\S]*?\3(?!`))/m).filter((_, i) => i % 4 < 2).map((part, i) => i % 2 ? part
    : part.replace(/\]\((\/(?!\/)|#)/g, (m, c) => `](${abs(c)}`).replace(/^( {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*<?)(\/(?!\/)|#)/gm, (m, def, c) => `${def}${abs(c)}`)).join("");
}

export function blogPages(posts = loadPosts()) {
  return posts.map((p) => ({
    path: `/blog/${p.slug}`, title: p.title, description: p.description,
    markdown: `# ${escapeText(p.title)}\n\n*${escapeText(`${p.author}, ${p.role}. ${p.date}.`)}*\n\n${absoluteLinks(plainBody(p.body).trim(), `/blog/${p.slug}`)}\n\nSource: ${SITE}/blog/${p.slug}\n`,
  }));
}

export const indexLink = (p) => `- [${escapeText(p.title)}](${SITE}${p.path}.md): ${escapeText(p.description)}`;

export function build() {
  const home = read("index.html");
  const summary = meta(home, "description");
  const features = htmlPage("features.html", "/features");
  const docs = docsPages();
  const handbook = CHAPTERS.map((slug) => htmlPage(`handbook/${slug}.html`, `/handbook/${slug}`));
  const blog = blogPages();
  const lede = clean(textOf(find(parse(read("docs/install.html")), (n) => hasClass(n, "lede")) ?? fail("docs/install.html has no .lede")));
  const head = `# Yoke\n\n> ${summary}\n\n${lede} Its documentation is written at three levels, for newcomers, builders and engineers; the Markdown pages below carry all three. They describe the latest release.\n`;
  const llms = `${head}
## Docs

${docs.map(indexLink).join("\n")}

## Features

${indexLink(features)}

## Operating Handbook

How a small team runs a large swarm of agents.

${handbook.map(indexLink).join("\n")}

## Blog

${blog.map(indexLink).join("\n")}

## Optional

- [Changelog](${SITE}/changelog): every user-facing change to Yoke, newest first ([RSS](${SITE}/changelog/rss.xml)).
- [Source code](https://github.com/yoke-is/yoke): the open-source Yoke app on GitHub.
- [Full text](${SITE}/llms-full.txt): every page above in one file.
`;
  const pages = [...docs, features, ...handbook, ...blog];
  const full = `${head}\n${pages.map((p) => p.markdown).join("\n---\n\n")}`;
  const out = { "llms.txt": llms, "llms-full.txt": full };
  for (const p of pages) out[`${p.path.slice(1)}.md`] = p.markdown;
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [path, text] of Object.entries(build())) {
    writeFileSync(new URL(`public/${path}`, ROOT), text);
    console.log(`public/${path} (${text.length} bytes)`);
  }
}
