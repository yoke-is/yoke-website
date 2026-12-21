import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';
import { JOIN_HTML } from '../src/join.js';

// The controls a phone audit found under 44px, by page. The join page comes from the Worker, so the
// test writes its HTML into about:blank and shows the invite section its script would show.
const PAGES = [
  { path: '/', controls: ['.site-footer .footer-x', '.carousel-btn'] },
  { path: '/features', controls: ['.section-copy', '.site-footer .footer-x'] },
  { path: '/docs', controls: ['.heading-link'] },
  { path: '/signup', controls: ['.signup-updates input'] },
  { path: '/blog', controls: ['.blog-head > a'] },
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
    e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = e.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { w: Math.round(r.width), h: Math.round(r.height), hit: !!hit && (hit === e || e.contains(hit)), taken: taken(e, r) };
  }) };
}))()`;

test('every control the phone audit flagged is a 44px target on a phone, and leaves its neighbours their taps', { skip: !chromePath, timeout: 120000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    const wrong = [];
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const page of PAGES) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      const url = page.html ? 'about:blank' : origin + page.path;
      await send('Page.navigate', { url });
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`)) break;
        await sleep(50);
      }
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
