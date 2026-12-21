// Run: node --test test/*.test.mjs — yoke.is never uses fully rounded "pill" shapes. Buttons, inputs, chips
// and tags get a small radius (4-8px); only true circles (equal width and height, e.g. dots, step numbers,
// round icon buttons) may use 50%.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MAX_PX = 22;      // the largest card radius on the site (20px) plus a focus ring's offset
const MAX_EM = 0.8;
// Brand marks drawn in CSS, not controls: the logo's amber bar is a capsule by design.
const ALLOWED = new Set([".bar"]);

async function files(dir, exts) {
  const out = [];
  for (const d of await readdir(join(ROOT, dir), { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) { if (d.name !== "vendor") out.push(...await files(p, exts)); }
    else if (exts.some((e) => d.name.endsWith(e))) out.push(p);
  }
  return out;
}

const decl = (body, prop) => body.match(new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`))?.[1].trim();

// Every reason a rule's border-radius reads as a pill; empty when it doesn't. sizeOnly skips the circle
// test, for values seen without the element's width and height.
function pillProblems(selector, body, { sizeOnly = false } = {}) {
  const radius = decl(body, "border-radius");
  if (!radius || ALLOWED.has(selector.trim())) return [];
  const problems = [];
  const width = decl(body, "width"), height = decl(body, "height");
  for (const v of radius.split(/\s+/)) {
    const n = parseFloat(v);
    if (v.endsWith("%")) {
      if (!sizeOnly && n >= 50 && !(width && width === height)) problems.push(`${v} on a non-circle`);
    } else if (v.endsWith("em") && !v.endsWith("rem")) {
      if (n > MAX_EM) problems.push(`${v} is pill-sized`);
    } else if (v.endsWith("px") || v.endsWith("rem")) {
      const px = v.endsWith("rem") ? n * 16 : n;
      if (px > MAX_PX) problems.push(`${v} is pill-sized`);
      const h = height && height.endsWith("px") ? parseFloat(height) : null;
      if (h && px >= h / 2 && width !== height) problems.push(`${v} is half its ${height} height`);
    }
  }
  return problems;
}

test("no pill radii: every border-radius in the site's CSS is small, or 50% on a true circle", async () => {
  const bad = [];
  for (const f of await files("public", [".css"])) {
    // The Features demos' copy of the Yoke app's CSS (tools/app-ui.mjs): it must match the app,
    // whose own src/radius.test.ts holds it to the same rule.
    if (f === join("public", "app-ui.css")) continue;
    const css = (await readFile(join(ROOT, f), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const p of pillProblems(selector, body)) bad.push(`${f}: ${selector.trim()} → ${p}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("no pill radii in markup or worker-rendered pages either", async () => {
  const bad = [];
  for (const f of [...await files("public", [".html", ".js"]), ...await files("src", [".js"])]) {
    const text = await readFile(join(ROOT, f), "utf8");
    for (const m of text.matchAll(/border-?radius["']?\s*[:=]\s*["']?([^;"'`}]+)|rounded-full/gi)) {
      // Without the element's size a 50% can't be told from a circle, so markup is checked for size only.
      const problems = m[1] ? pillProblems("", `border-radius: ${m[1]}`, { sizeOnly: true }) : ["rounded-full"];
      for (const p of problems) bad.push(`${f}: ${m[0]} → ${p}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("pill check: catches 999px, half-height capsules and 50% on non-circles; spares circles", () => {
  assert.deepEqual(pillProblems(".a", "padding: 1px 10px; border-radius: 999px;"), ["999px is pill-sized"]);
  assert.deepEqual(pillProblems(".a", "height: 20px; border-radius: 10px;"), ["10px is half its 20px height"]);
  assert.deepEqual(pillProblems(".a", "padding: 4px; border-radius: 50%;"), ["50% on a non-circle"]);
  assert.deepEqual(pillProblems(".a", "padding: .3em; border-radius: 2em;"), ["2em is pill-sized"]);
  assert.deepEqual(pillProblems(".dot", "width: 14px; height: 14px; border-radius: 50%;"), []);
  assert.deepEqual(pillProblems(".chip", "padding: 1px 10px; border-radius: 4px;"), []);
  assert.deepEqual(pillProblems("", "border-radius: 50%", { sizeOnly: true }), []);
});
