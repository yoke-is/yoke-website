// Run: node --test test/logo.test.mjs — the o of the "yoke" wordmark is drawn in the rake's amber.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const O = "M66 -38 A18 18 0 1 0 66 -2 A18 18 0 1 0 66 -38";
const RAKE_BAR = "M0.4 -66.9 H32.5";

function strokeOf(svg, d) {
  const path = svg.match(/<path\b[^>]*\/>/g)?.find((p) => p.includes(`d="${d}"`));
  return path?.match(/stroke="([^"]+)"/)?.[1];
}

test("the logo's o is its own path, stroked in the rake bar's amber", async () => {
  const svg = await readFile(new URL("../public/logo.svg", import.meta.url), "utf8");
  assert.equal(strokeOf(svg, RAKE_BAR), "#FFB200");
  assert.equal(strokeOf(svg, O), strokeOf(svg, RAKE_BAR));
});
