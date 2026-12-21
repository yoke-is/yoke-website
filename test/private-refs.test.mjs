// Everything under public/ is served to anyone. This test fails when a served file points into
// private development history: a bare pull request number, a task id or ticket id, or the name of
// one of the agents that work on the site.
//
// The agent names are stored only as truncated SHA-256 digests, and a failure prints the file,
// line and kind of reference, never the matched text, so neither this file nor a CI log spells
// out the names it looks for.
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
const TEXT = /\.(html|css|js|mjs|md|json|txt|xml|svg)$|(^|\/)_headers$/;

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
// Product words that share the task-id shape.
const NOT_IDS = new Set(["yoke-app", "yoke-docs", "yoke-env"]);

// Returns [{ line, kind }] for one file's text; never the matched text itself.
export function findPrivateRefs(text, { file = "", names = NAMES } = {}) {
  const allowed = ALLOWED[file] ?? [];
  const found = [];
  text.split("\n").forEach((line, i) => {
    const add = (kind) => found.push({ line: i + 1, kind });
    if (!file.endsWith(".css")) {
      for (const m of line.matchAll(/(?<![&\w/#])#(\d{2,})\b/g)) {
        const before = line.slice(0, m.index);
        // A pull request in the public app repository says which repository it is in.
        if (/yoke-is\/yoke\s*$/.test(before)) continue;
        // A colour value, such as fill="#111" or color: #222.
        if (/[:=]\s*["']?$/.test(before)) continue;
        if (allowed.includes(m[0])) continue;
        add("a bare pull request number");
      }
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
    else if (TEXT.test(p)) yield p;
  }
}

test("private references: no served file points into private development history", () => {
  const problems = [];
  let scanned = 0;
  for (const p of files(PUBLIC)) {
    const file = relative(ROOT, p).split("\\").join("/");
    scanned++;
    for (const { line, kind } of findPrivateRefs(readFileSync(p, "utf8"), { file })) problems.push(`${file}:${line}: ${kind}`);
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
});
