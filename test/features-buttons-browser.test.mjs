import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';

/** Each drawn button with words in the page's demos (Refresh is a span on /features): its words, the contrast
 *  of their color with what is painted behind them, and whether the demo's frame cuts it off. */
const BUTTONS = `(() => {
  const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  // The colors painted over each other, first to last, on white: any CSS color the browser reads, with its alpha.
  const paint = (colors) => {
    ink.fillStyle = '#fff'; ink.fillRect(0, 0, 1, 1);
    for (const c of colors) { ink.fillStyle = c; ink.fillRect(0, 0, 1, 1); }
    return [...ink.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (rgb) => { const [r, g, b] = rgb.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  return [...document.querySelectorAll('*')].map(h => h.shadowRoot).filter(Boolean).flatMap(root => [...root.querySelectorAll('button, .btn, .deploy-refresh')])
    .filter(b => b.innerText.trim() && b.getClientRects().length)
    .map(b => {
      const behind = [], at = b.getBoundingClientRect(), frame = b.closest('.yk-frame')?.getBoundingClientRect();
      for (let e = b; e; e = e.parentElement ?? e.getRootNode().host) behind.unshift(getComputedStyle(e).backgroundColor);
      const [dark, bright] = [light(paint(behind)), light(paint([...behind, getComputedStyle(b).color]))].sort((x, y) => x - y);
      return { words: b.innerText.trim().replace(/\\s+/g, ' '), contrast: (bright + 0.05) / (dark + 0.05), cut: !!frame && (at.top < frame.top || at.bottom > frame.bottom || at.left < frame.left || at.right > frame.right) };
    });
})()`;

test('the words on every button in the Features demos can be told from the button', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    for (const width of [1440, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
      await send('Page.navigate', { url: `${origin}/features` });
      let ready = false;
      for (let i = 0; i < 200 && !ready; i++) {
        ready = await evaluate(`location.pathname === '/features' && document.readyState === 'complete' && innerWidth === ${width}
          && [...document.querySelectorAll('.demo-host')].every(h => h.shadowRoot && [...h.shadowRoot.querySelectorAll('link')].every(l => l.sheet))`);
        if (!ready) await sleep(50);
      }
      assert.ok(ready, `/features and its demos loaded at ${width}px`);
      const buttons = await evaluate(BUTTONS);
      for (const words of ['Move paused agents', 'Move back']) assert.deepEqual(buttons.filter(b => b.words === words).map(b => b.cut), [false], `${words} is drawn whole at ${width}px`);
      assert.deepEqual(buttons.filter(b => b.contrast < 4.5).map(b => `${b.words}: ${b.contrast.toFixed(2)}`), [], `at ${width}px`);
    }
  });
});
