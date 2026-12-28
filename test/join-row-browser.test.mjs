import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';
import worker from '../src/worker.js';

const ROOM = '0123456789abcdef0123456789abcdef';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

test('the invite page puts the second way to open an invite to the right of the main button, or whole under it when too narrow', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    await send('Emulation.setUserAgentOverride', { userAgent: MAC });
    // A reusable link opens in the browser first; on a Mac, a single-use one opens in the app first.
    for (const [secret, main, other] of [['k=KEY', 'open', 'mac'], ['w=TOKEN', 'mac', 'open']]) {
      await send('Page.navigate', { url: `${origin}/join/${ROOM}?${main}#${secret}&i=INV&n=Garden&r=viewer&relay=https://yoke.is` });
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`location.search === '?${main}' && document.getElementById('invite')?.hidden === false`)) break;
        await sleep(50);
      }
      for (const [width, beside] of [[1280, true], [390, true], [320, false]]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        const [a, b, cls] = await evaluate(`(() => { const box = (id) => { const { left, right, top, bottom } = document.getElementById(id).getBoundingClientRect(); return { left, right, top, bottom }; };
          return [box('${main}'), box('${other}'), document.getElementById('${main}').className]; })()`);
        const at = `${main} first at ${width}: ${JSON.stringify([a, b])}`;
        assert.equal(cls, 'button', at);
        if (beside) assert.ok(b.left > a.right && Math.abs(a.top + a.bottom - b.top - b.bottom) < 4, at);
        else assert.ok(b.top >= a.bottom && b.left === a.left && b.right <= width, at);
      }
    }
  }, (request) => worker.fetch(request, { WEB_JOIN_RELAY: 'https://yoke.is' }, {}));
});
