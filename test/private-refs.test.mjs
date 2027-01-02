// Everything under public/ is served to anyone. This test fails when a served file points into
// private development history: a bare pull request number, a task id or ticket id. A failure
// prints the file, line and kind of reference, never the matched text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = join(ROOT, "public");
// Third-party code, served unchanged.
const SKIP_DIRS = new Set([join(PUBLIC, "vendor")]);


// Fictional examples the pages show on purpose, by file.
const ALLOWED = {
  "public/features.html": ["#412", "#415", "#418"],
  "public/docs/chat-and-board.md": ["yoke-7k2"],
  "public/docs/chat-and-board.html": ["yoke-7k2"],
  "public/llms-full.txt": ["yoke-7k2"],
  "public/release-visuals/v0.1.44.json": ["#12"],
};
// Product words that share the task-id shape; a new one is added here.
const NOT_IDS = new Set(["yoke-app", "yoke-docs", "yoke-env", "yoke-team"]);

// The one repository whose pull requests a page may cite.
const PUBLIC_REPO = "yoke-is/yoke";
const AFTER_PUBLIC_REPO = /(?<![\w.\/-])yoke-is\/yoke\s*$/;
// A colour value: the property or function it belongs to, then only CSS value tokens up to it, as in
// color: #999, "background_color": "#000000", --ink: #888, border: 1px solid #999 and
// linear-gradient(to right, rgba(0, 0, 0, .5), #888), and <meta name="theme-color" content="#999">.
// Prose after the property, as in "Background: fixed in #412", is not. "Color: #412" still reads
// as a colour: the two can't be told apart. Each token ends where the next can't continue it, so a
// long run of digits can't be split many ways.
const CSS_VALUE = String.raw`(?:\s|[,"'()/]|!important|-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%|deg)?(?![\d.])|#[0-9a-f]{3,8}(?![0-9a-f])|(?:rgba?|hsla?|var|url)\(|--[\w-]+(?![\w-])|(?:solid|dashed|dotted|double|inset|none|transparent|to|left|right|top|bottom|center)(?![\w-]))*`;
const COLOUR = new RegExp(
  String.raw`(?:(?:colou?r|fill|stroke|background|shadow|border|outline)[\w-]*["']?\s*[:=]|(?<![\w!-])--[\w-]+\s*:|gradient\(|colou?r["']\s+content=|<\w*colou?r>)` + CSS_VALUE + "$",
  "i",
);

// Returns [{ line, kind }] for one file's text; never the matched text itself.
// Ticket ids are 8 lowercase hex characters; task ids are yoke- and 3 to 5 characters, with .N for a child.
export function findPrivateRefs(text, { file = "" } = {}) {
  const allowed = ALLOWED[file] ?? [];
  const found = [];
  text.split("\n").forEach((line, i) => {
    const add = (kind) => found.push({ line: i + 1, kind });
    if (!file.endsWith(".css")) {
      for (const m of line.matchAll(/(?<![&\w/#])#(\d{2,})\b/g)) {
        const before = line.slice(0, m.index);
        // A pull request in the public app repository says which repository it is in.
        if (AFTER_PUBLIC_REPO.test(before)) continue;
        // A colour value, such as fill="#999" or color: #888.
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
  assert.deepEqual(kinds("a page that cites #412 in prose"), ["a bare pull request number"]);
  assert.deepEqual(kinds("fixed in #412, see the commit"), ["a bare pull request number"]);
  assert.deepEqual(kinds("derived from yoke-is/yoke #439"), []);
  assert.deepEqual(kinds("see yoke-is/yoke#439"), []);
  assert.deepEqual(kinds('fill="#999" and color: #888 and it&#39;s rank #1'), []);
  assert.deepEqual(kinds("PR: #412"), ["a bare pull request number"]);
  assert.deepEqual(kinds("Closes: #412 and ref=#412"), ["a bare pull request number", "a bare pull request number"]);
  const html = { file: "public/index.html" };
  assert.deepEqual(kinds('<p style="box-shadow: 0 2px 8px #0001; border: 1px solid #999">', html), []);
  assert.deepEqual(kinds('"background_color": "#000000", "theme_color": "#11223344"', html), []);
  assert.deepEqual(kinds("--ink: #888; background: linear-gradient(#999, #888)", html), []);
  assert.deepEqual(kinds("color: #41234; fill: #4123456", html), ["a bare pull request number", "a bare pull request number"]);
  for (const colour of [
    "background: linear-gradient(to right, rgba(0, 0, 0, .5), #999)", "color: var(--x, #999) !important",
    '<meta name="theme-color" content="#999999">', "<TileColor>#999999</TileColor>",
  ]) {
    assert.deepEqual(kinds(colour, html), [], colour);
  }
  assert.deepEqual(kinds("<!--fix: #412 -->", html), ["a bare pull request number"]);
  for (const prose of ["<p>Background: fixed in #412</p>", "Border: see PR #412", "Color (see #412)", "fill (#412)"]) {
    assert.deepEqual(kinds(prose, html), ["a bare pull request number"], prose);
  }
  assert.deepEqual(kinds("box-shadow: 0 2px 8px #41234", { file: "public/a.css" }), []);
  assert.deepEqual(kinds("see docs/page.html#2 and docs/chat.md#412"), []);
  assert.deepEqual(kinds("from xyoke-is/yoke #412"), ["a bare pull request number"]);
  assert.deepEqual(kinds("see other-org/repo#412 and #413"), ["a bare pull request number", "a pull request in another repository"]);
  assert.deepEqual(kinds("https://github.com/other-org/repo/pull/412"), ["a pull request in another repository"]);
  assert.deepEqual(kinds("https://github.com/yoke-is/yoke/pull/439"), []);
  assert.deepEqual(findPrivateRefs("fine\nfrom #412"), [{ line: 2, kind: "a bare pull request number" }]);
  assert.deepEqual(kinds("filed as yoke-q3x9k.2"), ["a task id or private repository name"]);
  assert.deepEqual(kinds("yoke-env and yoke-docs-level"), []);
  assert.deepEqual(kinds("ticket 3fa9c01b came back"), ["a ticket id"]);
  assert.deepEqual(kinds("color: #1f2937aa"), []);
  assert.deepEqual(kinds("v0.1.10 and deadbeef and 12345678 and /img/4e7311a29e4a692c.webp"), []);
  assert.deepEqual(kinds("#412", { file: "public/features.html" }), []);
  assert.deepEqual(kinds("#412", { file: "public/index.html" }), ["a bare pull request number"]);
  assert.deepEqual(kinds("`yoke-7k2`", { file: "public/llms-full.txt" }), []);
  assert.deepEqual(kinds("`yoke-7k2`", { file: "public/index.html" }), ["a task id or private repository name"]);
});
