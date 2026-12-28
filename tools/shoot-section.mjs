// One section of a page, shot headless from this checkout's public/ (no npm deps; Node >= 22, local Chrome).
// Usage: node tools/shoot-section.mjs PAGE SELECTOR OUT_DIR [--width 1440] [--base REF]
//   node tools/shoot-section.mjs docs/agents '#accountability' /tmp/shots --base origin/main
// public/ is served on a free port and Chrome takes a free debugging port, so two runs never meet.
// A heading's section runs to the next shown heading of the same or a higher rank. Docs pages are
// shot at each reader level (novice.png, builder.png, engineer.png); other pages as page.png.
// --base REF also shoots REF's public/ (base-novice.png ...), for a before and after.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const LEVELS = ['novice', 'builder', 'engineer'];

/** The section's box in page pixels, or why there is none. Runs in the page. */
export const SECTION_BOX = (selector) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return { error: 'no element matches it' };
  const shown = (e) => e.getClientRects().length > 0;
  if (!shown(el)) return { hidden: true, error: 'the element is hidden at this level' };
  const rankOf = (e) => Number(/^H([1-6])$/.exec(e.tagName)?.[1] ?? 0);
  const top = el.getBoundingClientRect().top + scrollY;
  let bottom = el.getBoundingClientRect().bottom + scrollY;
  const rank = rankOf(el);
  if (rank) {
    const all = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')];
    const next = all.slice(all.indexOf(el) + 1).find((h) => shown(h) && rankOf(h) <= rank);
    const end = el.closest('article, main') ?? document.body;
    bottom = next ? next.getBoundingClientRect().top + scrollY : end.getBoundingClientRect().bottom + scrollY;
  }
  const height = Math.ceil(bottom - top);
  return height > 0 ? { top: Math.floor(top), height } : { error: 'the section has no height' };
})()`;

/** Shoots `selector` on `page` with the withBrowser of `browserModule`, writing PNGs named `prefix`LEVEL.png.
 *  A level where the section is hidden is skipped; it fails only when no level could be shot.
 *  `handler` answers paths that aren't files in public/, as withBrowser's does. */
async function shoot(browserModule, { page, selector, out, width, prefix, handler }) {
  const { withBrowser } = await import(browserModule);
  const written = [];
  const problems = [];
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    const url = `${origin}/${page.replace(/^\//, '')}`;
    const res = await fetch(url, { redirect: 'manual' });
    await res.body?.cancel();
    if (res.status !== 200) throw new Error(`${page}: the page answered ${res.status}`);
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    let loaded = false;
    for (let i = 0; i < 200; i++) {
      if (await evaluate(`document.readyState === 'complete' && location.href === ${JSON.stringify(url)}`)) { loaded = true; break; }
      await sleep(50);
    }
    if (!loaded) throw new Error(`${page}: the page didn't finish loading in 10 s`);
    await evaluate('document.fonts.ready.then(() => true)');
    const levelled = await evaluate('!!document.querySelector(".doc-level")');
    for (const level of levelled ? LEVELS : [null]) {
      const name = `${page} ${selector}${level ? ` (${level})` : ''}`;
      if (level) await evaluate(`document.documentElement.dataset.doclevel = ${JSON.stringify(level)}`);
      // Finite animations (the hero rake, transitions) jump to their end, so nothing is half drawn.
      await evaluate('document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }); true');
      // Grow the viewport to the whole page, then measure: a clip below the viewport captures from the
      // wrong offset, and vh-sized parts reflow at the new height. Each level starts from the same
      // 900 px, so one level's height never carries into the next. Repeat until the height holds.
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      let full = 0;
      let settled = false;
      for (let i = 0; i < 5 && !settled; i++) {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)');
        settled = h === full;
        if (settled) break;
        full = h;
        await send('Emulation.setDeviceMetricsOverride', { width, height: full, deviceScaleFactor: 1, mobile: false });
        await sleep(200);
      }
      if (!settled) console.log(`${name}: the page height kept changing; shot at ${full} px`);
      const box = await evaluate(SECTION_BOX(selector));
      if (box.error) {
        problems.push(`${name}: ${box.error}`);
        console.log(`skipped ${name}: ${box.error}`);
        continue;
      }
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: box.top, width, height: box.height, scale: 1 } });
      const file = join(out, `${prefix}${level ?? 'page'}.png`);
      await writeFile(file, Buffer.from(data, 'base64'));
      written.push(file);
      console.log(`${file} ${width}x${box.height}`);
    }
  }, handler);
  if (!written.length) throw new Error(problems.join('\n'));
  return written;
}

/** Whether a failed shoot only found no such page or section: at a base ref, that means nothing to compare.
 *  Any other failure (Chrome, a load timeout, a base too old to serve) is a real one. */
export const nothingToCompare = (message) => message.split('\n').every((line) => /: (no element matches it|the page answered 404)$/.test(line));

/** REF's public/ and test/, unpacked into `dir`. */
function unpack(repo, ref, dir) {
  const commit = execFileSync('git', ['-C', repo, 'rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const tar = execFileSync('git', ['-C', repo, 'archive', '--format=tar', commit, 'public', 'test'], { maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
}

/** Writes the shots and returns their paths; with `base`, REF's public/ is shot too, from a scratch copy.
 *  `handler` serves a page that isn't in this checkout's public/; the base never has it. */
export async function shootSection({ page, selector, out, width = 1440, base, handler }) {
  if (!Number.isInteger(width) || width <= 0) throw new Error(`--width must be a whole number of pixels, not ${width}`);
  await mkdir(out, { recursive: true });
  const repo = fileURLToPath(new URL('..', import.meta.url));
  const copy = base ? await mkdtemp(join(tmpdir(), 'yoke-site-base-')) : null;
  try {
    if (base) {
      try { unpack(repo, base, copy); } catch (e) { throw new Error(`--base ${base}: ${String(e.stderr || e.message).trim()}`); }
    }
    const written = await shoot(new URL('../test/browser.mjs', import.meta.url).href, { page, selector, out, width, prefix: '', handler });
    if (!base) return written;
    // A section new on this branch has nothing to compare with at the base: keep this side's shots.
    try {
      return [...written, ...(await shoot(pathToFileURL(join(copy, 'test/browser.mjs')).href, { page, selector, out, width, prefix: 'base-' }))];
    } catch (e) {
      if (!nothingToCompare(e.message)) throw e;
      console.log(`no base shots at ${base}: ${e.message}`);
      return written;
    }
  } finally {
    if (copy) await rm(copy, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { width: { type: 'string' }, base: { type: 'string' } } });
  const [page, selector, out] = positionals;
  if (!page || !selector || !out) {
    console.error('Usage: node tools/shoot-section.mjs PAGE SELECTOR OUT_DIR [--width 1440] [--base REF]');
    process.exit(2);
  }
  try {
    await shootSection({ page, selector, out, width: Number(values.width ?? 1440), base: values.base });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
