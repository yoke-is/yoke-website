// Run: node --test test/*.test.mjs — an epic's layered icon is drawn at the size the Yoke app draws it.
//
// The app draws it with `icon(Layers, 12)` in src/components/beadMark.ts. The site's demos copy
// that glyph, so it must keep that size in the markup and on screen, where the demo stylesheets
// could otherwise stretch it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { appRef, readAppFile } from "../tools/app-ui.mjs";
import { chromePath, withBrowser } from "./browser.mjs";

const EPIC_GLYPH = 12;
const LAYERS = 'd="m12 2 10 5-10 5L2 7z"';
const pub = new URL("../public/", import.meta.url);

async function htmlPages(dir = pub) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === "vendor") continue;
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);
    if (entry.isDirectory()) out.push(...(await htmlPages(url)));
    else if (entry.name.endsWith(".html")) out.push(url);
  }
  return out;
}

test("every epic icon in the site's markup is the app's glyph size", async () => {
  let found = 0;
  for (const page of await htmlPages()) {
    const html = await readFile(page, "utf8");
    for (const svg of html.match(/<svg[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg>/g) ?? []) {
      if (!svg.includes(LAYERS)) continue;
      found++;
      const open = svg.slice(0, svg.indexOf(">"));
      const name = page.pathname.split("/public/")[1];
      assert.match(open, new RegExp(`\\bwidth="${EPIC_GLYPH}"`), `${name}: epic icon width`);
      assert.match(open, new RegExp(`\\bheight="${EPIC_GLYPH}"`), `${name}: epic icon height`);
    }
  }
  assert.ok(found > 0, "no epic icons found: update LAYERS to the glyph the site draws");
});

test("epic icons on the Features page render at the app's glyph size", { skip: !chromePath && !process.env.CI && "Chrome is not installed", timeout: 30000 }, async () => {
  assert.ok(chromePath, "CI requires Chrome for the epic icon size check");
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    await send("Page.navigate", { url: `${origin}/features.html` });
    for (let i = 0; i < 100; i++) {
      if (await evaluate('document.readyState === "complete"')) break;
      await sleep(50);
    }
    for (const width of [390, 1440]) {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const sizes = await evaluate(`(async () => {
        const roots = () => [document, ...[...document.querySelectorAll('*')].map((e) => e.shadowRoot).filter(Boolean)];
        const marks = () => roots().flatMap((r) => [...r.querySelectorAll('svg')].filter((s) => s.querySelector('path[${LAYERS}]')));
        // Wait for each demo's stylesheets, so the size measured is the styled one.
        for (let i = 0; i < 100 && !roots().every((r) => [...r.querySelectorAll('link[rel=stylesheet]')].every((l) => l.sheet)); i++) await new Promise((r) => setTimeout(r, 30));
        return marks().map((s) => { const b = s.getBoundingClientRect(); return [b.width, b.height]; });
      })()`);
      assert.ok(sizes.length >= 2, `${width}px: expected the board demo's epic icons, found ${sizes.length}`);
      for (const [w, h] of sizes) assert.deepEqual([w, h], [EPIC_GLYPH, EPIC_GLYPH], `${width}px viewport: epic icon is ${w}x${h}`);
    }
  });
});

// YOKE_SKIP_DRIFT=1 (pull requests in CI) leaves this to the daily run, so an app change never
// blocks an unrelated site change. Offline runs skip it; CI never does.
test("app drift: the app still draws an epic's icon at the site's glyph size", async (t) => {
  if (process.env.YOKE_SKIP_DRIFT) return t.skip("YOKE_SKIP_DRIFT is set; the daily run checks drift");
  const file = "src/components/beadMark.ts";
  let src;
  try {
    if (process.env.YOKE_APP_DIR) src = await readFile(join(process.env.YOKE_APP_DIR, file), "utf8");
    else src = await readAppFile(await appRef(), file);
  } catch (e) {
    if (process.env.CI) assert.fail(`can't read the Yoke app's ${file}: ${e.message}`);
    return t.skip(`offline, can't read the Yoke app's ${file}: ${e.message}`);
  }
  const found = src.match(/icon\(Layers,\s*(\d+)\)/);
  assert.ok(found, `icon(Layers, N) not found in the app's ${file}: update this test`);
  assert.equal(Number(found[1]), EPIC_GLYPH, `the app draws epic icons at ${found[1]}px: update EPIC_GLYPH and the site's epic icons`);
});
