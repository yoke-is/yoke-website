import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';
import { JOIN_HTML } from '../src/join.js';

// The controls a phone audit found under 44px, by page. The join page comes from the Worker, so the
// test writes its HTML into about:blank and shows the invite section its script would show.
const PAGES = [
  { path: '/', controls: ['.section-copy', '.site-footer .footer-x', '.carousel-btn'] },
  { path: '/features', controls: ['.section-copy', '.serves a', '.site-footer .footer-x'] },
  { path: '/docs', controls: ['.section-copy'] },
  { path: '/docs/chat-and-board', controls: ['.section-copy'] },
  { path: '/terms', controls: ['.section-copy'] },
  { path: '/principles/humans-and-agents', controls: ['.section-copy'] },
  { path: '/app-tour', controls: ['.section-copy'] },
  { path: '/blog/why-im-building-yoke', controls: ['.section-copy'] },
  { path: '/signup', controls: ['.signup-updates input'] },
  { path: '/blog', controls: ['.section-copy', '.blog-head > a'] },
  { path: '/join', html: JOIN_HTML, show: ['invite', 'mac'], controls: ['a.mac'] },
];

// Each visible match's box, whether a tap at its centre lands on it rather than a neighbour, and the
// neighbours it takes taps from: a 44px box grown past its icon can reach over the link beside it.
const measure = (selectors) => `(() => ${JSON.stringify(selectors)}.map(sel => {
  const all = [...document.querySelectorAll('a[href], button, input, select, textarea, summary')].filter(e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  const taken = (e, r) => all.filter(n => !n.contains(e) && !e.contains(n) && [...n.getClientRects()].some(q => {
    const left = Math.max(q.left, r.left), right = Math.min(q.right, r.right), top = Math.max(q.top, r.top), bottom = Math.min(q.bottom, r.bottom);
    return right - left > .5 && bottom - top > .5 && e.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
  })).map(n => (n.getAttribute('aria-label') || n.textContent).trim());
  const shown = [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  return { sel, boxes: shown.map(e => {
    // A carousel card is measured where it comes to rest: at the start of its track.
    e.closest('.track > li')?.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' });
    e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = e.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { w: Math.round(r.width), h: Math.round(r.height), hit: !!hit && (hit === e || e.contains(hit)), taken: taken(e, r) };
  }) };
}))()`;

// Waits until the page at `url` has loaded with `controls` and every stylesheet, or fails after `limit` ms,
// naming what is missing. A page's 'complete' isn't enough: a control can come from a script, and one whose
// stylesheet failed measures 16x6.
async function loaded({ evaluate, sleep }, url, controls, limit = 20000) {
  const end = Date.now() + limit;
  for (;;) {
    // A stylesheet still on its way has no sheet; one that failed has a sheet whose rules can't be read.
    const missing = await evaluate(`location.href !== ${JSON.stringify(url)} || document.readyState !== 'complete' ? ['the page'] : [
      ...${JSON.stringify(controls)}.filter(sel => !document.querySelector(sel)),
      ...[...document.querySelectorAll('link[rel="stylesheet"]')].filter(l => { try { return !l.sheet.cssRules; } catch { return true; } }).map(l => l.getAttribute('href'))]`);
    if (!missing.length) return;
    if (Date.now() > end) assert.fail(`${url} still lacks ${missing.join(', ')} after ${limit} ms`);
    await sleep(50);
  }
}

test('a page is measured only once its controls and stylesheets are there', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (browser) => {
    const { origin, send } = browser;
    const url = `${origin}/features`;
    const lacks = (what) => assert.rejects(loaded(browser, url, ['.section-copy'], 1500), { message: `${url} still lacks ${what} after 1500 ms` });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*/heading-links.mjs' }] });
    await send('Page.navigate', { url });
    await lacks('the page');
    // Let the held request go: what was late is waited for.
    await send('Fetch.disable');
    await loaded(browser, url, ['.section-copy']);
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*/features.css'] });
    await send('Page.navigate', { url: 'about:blank' });
    await loaded(browser, 'about:blank', []);
    await send('Page.navigate', { url });
    await lacks('/features.css');
  });
});

test('every control the phone audit flagged is a 44px target on a phone, and leaves its neighbours their taps', { skip: !chromePath, timeout: 120000 }, async () => {
  await withBrowser(async (browser) => {
    const { origin, send, evaluate, sleep } = browser;
    const wrong = [];
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const page of PAGES) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      const url = page.html ? 'about:blank' : origin + page.path;
      await send('Page.navigate', { url });
      await loaded(browser, url, page.html ? [] : page.controls);
      if (page.html) {
        await evaluate(`(() => { document.open(); document.write(${JSON.stringify(page.html.replace(/<script[\s\S]*?<\/script>/g, ''))}); document.close();
          for (const id of ${JSON.stringify(page.show)}) document.getElementById(id).hidden = false; return true; })()`);
      }
      await evaluate('document.fonts.ready.then(() => true)');
      await sleep(300);
      for (const width of [390, 360]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true });
        for (const { sel, boxes } of await evaluate(measure(page.controls))) {
          const at = `${page.path} at ${width}: ${sel}`;
          if (!boxes.length) wrong.push(`${at} isn't on the page`);
          for (const b of boxes) {
            if (b.w < 44 || b.h < 44) wrong.push(`${at} is ${b.w}x${b.h}`);
            if (!b.hit) wrong.push(`${at}: a tap at its centre lands on something else`);
            for (const name of b.taken) wrong.push(`${at} takes taps from "${name}"`);
          }
        }
      }
    }
    assert.deepEqual(wrong, []);
  });
});
