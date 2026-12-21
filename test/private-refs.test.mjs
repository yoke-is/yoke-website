// Everything under public/ is served to anyone. This test fails when a served file points into
// private development history: a bare pull request number, a task id or ticket id, or the name of
// one of the agents that work on the site.
//
// The agent names are stored as truncated, unsalted SHA-256 digests, and a failure prints the
// file, line and kind of reference, never the matched text, so neither this file nor a CI log
// spells the names out. That keeps them from being read at a glance; it is not secrecy, since
// anyone can hash a list of guesses and compare.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = join(ROOT, "public");
// Third-party code, served unchanged.
const SKIP_DIRS = new Set([join(PUBLIC, "vendor")]);

// To add a name: node -e 'console.log(require("crypto").createHash("sha256").update(process.argv[1].toLowerCase()).digest("hex").slice(0, 16))' NAME
export const digest = (word) => createHash("sha256").update(word.toLowerCase()).digest("hex").slice(0, 16);

const NAMES = new Set([
  "06cca3daa6a7169f", "0c27463993671779", "19e05df6b2e5fb94", "24fa74107107be23",
  "254ac4523be56a1a", "2655399acf997bc2", "26e3b2a5dc54dd58", "287782ef42356ef3",
  "3608e4bd0e693177", "3721e1a2ad55f5ac", "47612b3175fece07", "49ead2b1066bda1e",
  "4ce5019f09edebc7", "548a42517fa28525", "71ae1fa73547024d", "7c82602500857aa6",
  "7cadc15d609c4ae9", "7e5d4325a44714fc", "8192ccdff1a650ff", "914cb64a1bfac4c6",
  "967da82b5dd40e01", "9d053755e078005e", "9e135ab954828446", "ab906be12ca6d9f2",
  "b1e3c2ec1a80a8cc", "b2119ab8f1e39efc", "bd3de56071621915", "be5930d788cc4f01",
  "c8916e65e41f2329", "cfd90af8403941bf", "d33b57e3138875e9", "d8252e5d78f9b929",
  "da454b02b4700b1f", "f0a5da17e0ffa3a2", "f4946d1234689b07",
]);

// Fictional examples the pages show on purpose, by file.
const ALLOWED = {
  "public/features.html": ["#412"],
  "public/docs/chat-and-board.md": ["yoke-7k2"],
  "public/docs/chat-and-board.html": ["yoke-7k2"],
  "public/llms-full.txt": ["yoke-7k2"],
};
// Product words that share the task-id shape; a new one is added here.
const NOT_IDS = new Set(["yoke-app", "yoke-docs", "yoke-env"]);

// The one repository whose pull requests a page may cite.
const PUBLIC_REPO = "yoke-is/yoke";
const AFTER_PUBLIC_REPO = /(?<![\w.\/-])yoke-is\/yoke\s*$/;
// A colour value: the property or function it belongs to, then only CSS value tokens up to it, as in
// color: #111, "background_color": "#000000", --ink: #222, border: 1px solid #111 and
// linear-gradient(to right, rgba(0, 0, 0, .5), #222), and <meta name="theme-color" content="#111">.
// Prose after the property, as in "Background: fixed in #123", is not. "Color: #123" still reads
// as a colour: the two can't be told apart. Each token ends where the next can't continue it, so a
// long run of digits can't be split many ways.
const CSS_VALUE = String.raw`(?:\s|[,"'()/]|!important|-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%|deg)?(?![\d.])|#[0-9a-f]{3,8}(?![0-9a-f])|(?:rgba?|hsla?|var|url)\(|--[\w-]+(?![\w-])|(?:solid|dashed|dotted|double|inset|none|transparent|to|left|right|top|bottom|center)(?![\w-]))*`;
const COLOUR = new RegExp(
  String.raw`(?:(?:colou?r|fill|stroke|background|shadow|border|outline)[\w-]*["']?\s*[:=]|(?<![\w!-])--[\w-]+\s*:|gradient\(|colou?r["']\s+content=|<\w*colou?r>)` + CSS_VALUE + "$",
  "i",
);

// Returns [{ line, kind }] for one file's text; never the matched text itself.
// Ticket ids are 8 lowercase hex characters; task ids are yoke- and 3 to 5 characters, with .N for a child.
export function findPrivateRefs(text, { file = "", names = NAMES } = {}) {
  const allowed = ALLOWED[file] ?? [];
  const found = [];
  text.split("\n").forEach((line, i) => {
    const add = (kind) => found.push({ line: i + 1, kind });
    if (!file.endsWith(".css")) {
      for (const m of line.matchAll(/(?<![&\w/#])#(\d{2,})\b/g)) {
        const before = line.slice(0, m.index);
        // A pull request in the public app repository says which repository it is in.
        if (AFTER_PUBLIC_REPO.test(before)) continue;
        // A colour value, such as fill="#111" or color: #222.
        if ([3, 4, 6, 8].includes(m[1].length) && COLOUR.test(before)) continue;
        if (allowed.includes(m[0])) continue;
        add("a bare pull request number");
      }
    }
    for (const m of line.matchAll(/(?<![\w.\/-])([\w-]+\/[\w.-]+)#\d+\b|github\.com\/([\w-]+\/[\w.-]+)\/(?:pull|issues)\/\d+\b/g)) {
      const repo = m[1] ?? m[2];
      // A link to a page's numbered section, such as docs/page.html#2.
      if (/\.(html?|md)$/.test(repo)) continue;
      if (repo !== PUBLIC_REPO) add("a pull request in another repository");
    }
    for (const m of line.matchAll(/\byoke-[a-z0-9]{3,5}(?:\.\d+)*\b/g)) {
      const id = m[0].split(".")[0];
      if (NOT_IDS.has(id) || allowed.includes(id)) continue;
      add("a task id or private repository name");
    }
    for (const m of line.matchAll(/(?<![0-9a-f.\/#-])[0-9a-f]{8}(?![0-9a-f.\/-])/g)) {
      if (/[0-9]/.test(m[0]) && /[a-f]/.test(m[0])) add("a ticket id");
    }
    for (const m of line.matchAll(/[A-Za-z]+/g)) if (names.has(digest(m[0]))) add("an agent's name");
  });
  return found;
}

function* files(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(p)) yield* files(p); }
    else yield p;
  }
}

test("private references: no served file points into private development history", () => {
  const problems = [];
  let scanned = 0;
  for (const p of files(PUBLIC)) {
    const file = relative(ROOT, p).split("\\").join("/");
    const bytes = readFileSync(p);
    // Images and other binary files.
    if (bytes.includes(0)) continue;
    scanned++;
    for (const { line, kind } of findPrivateRefs(bytes.toString("utf8"), { file })) problems.push(`${file}:${line}: ${kind}`);
  }
  assert.ok(scanned > 50, `scanned ${scanned} files under public/`);
  assert.deepEqual(problems, [], "Reword these lines for a public reader. A fictional example a page shows on purpose goes in ALLOWED.");
});

test("private references: each kind is caught, and ordinary text is not", () => {
  const kinds = (text, opts) => findPrivateRefs(text, opts).map((f) => f.kind);
  assert.deepEqual(kinds("re-composed from their original #111 scenes"), ["a bare pull request number"]);
  assert.deepEqual(kinds("recoverable from #98, commit abc"), ["a bare pull request number"]);
  assert.deepEqual(kinds("derived from yoke-is/yoke #439"), []);
  assert.deepEqual(kinds("see yoke-is/yoke#439"), []);
  assert.deepEqual(kinds('fill="#111" and color: #222 and it&#39;s rank #1'), []);
  assert.deepEqual(kinds("PR: #123"), ["a bare pull request number"]);
  assert.deepEqual(kinds("Closes: #98 and ref=#98"), ["a bare pull request number", "a bare pull request number"]);
  const html = { file: "public/index.html" };
  assert.deepEqual(kinds('<p style="box-shadow: 0 2px 8px #0001; border: 1px solid #111">', html), []);
  assert.deepEqual(kinds('"background_color": "#000000", "theme_color": "#11223344"', html), []);
  assert.deepEqual(kinds("--ink: #222; background: linear-gradient(#111, #222)", html), []);
  assert.deepEqual(kinds("color: #12; fill: #12345", html), ["a bare pull request number", "a bare pull request number"]);
  for (const colour of [
    "background: linear-gradient(to right, rgba(0, 0, 0, .5), #111)", "color: var(--x, #111) !important",
    '<meta name="theme-color" content="#111111">', "<TileColor>#111111</TileColor>",
  ]) {
    assert.deepEqual(kinds(colour, html), [], colour);
  }
  assert.deepEqual(kinds("<!--fix: #123 -->", html), ["a bare pull request number"]);
  for (const prose of ["<p>Background: fixed in #123</p>", "Border: see PR #123", "Color (see #123)", "fill (#123)"]) {
    assert.deepEqual(kinds(prose, html), ["a bare pull request number"], prose);
  }
  assert.deepEqual(kinds("box-shadow: 0 2px 8px #12345", { file: "public/a.css" }), []);
  assert.deepEqual(kinds("see docs/page.html#2 and docs/chat.md#12"), []);
  assert.deepEqual(kinds("from xyoke-is/yoke #12"), ["a bare pull request number"]);
  assert.deepEqual(kinds("see other-org/repo#12 and #34"), ["a bare pull request number", "a pull request in another repository"]);
  assert.deepEqual(kinds("https://github.com/other-org/repo/pull/12"), ["a pull request in another repository"]);
  assert.deepEqual(kinds("https://github.com/yoke-is/yoke/pull/439"), []);
  assert.deepEqual(findPrivateRefs("fine\nfrom #111"), [{ line: 2, kind: "a bare pull request number" }]);
  assert.deepEqual(kinds("filed as yoke-q3x9k.2"), ["a task id or private repository name"]);
  assert.deepEqual(kinds("yoke-env and yoke-docs-level"), []);
  assert.deepEqual(kinds("ticket 3fa9c01b came back"), ["a ticket id"]);
  assert.deepEqual(kinds("color: #1f2937aa"), []);
  assert.deepEqual(kinds("v0.1.10 and deadbeef and 12345678 and /img/4e7311a29e4a692c.webp"), []);
  const names = new Set([digest("Zephyrine")]);
  assert.deepEqual(kinds("reviewed by zephyrine", { names }), ["an agent's name"]);
  assert.deepEqual(kinds("reviewed by someone", { names }), []);
  assert.deepEqual(kinds("#412", { file: "public/features.html" }), []);
  assert.deepEqual(kinds("#412", { file: "public/index.html" }), ["a bare pull request number"]);
  assert.deepEqual(kinds("`yoke-7k2`", { file: "public/llms-full.txt" }), []);
  assert.deepEqual(kinds("`yoke-7k2`", { file: "public/index.html" }), ["a task id or private repository name"]);
});
