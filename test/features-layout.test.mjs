import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromePath, withBrowser} from './browser.mjs';

test('Features grid and its demos fit phone, tablet and desktop viewports', {skip: !chromePath && !process.env.CI && 'Chrome is not installed', timeout: 30000}, async () => {
  assert.ok(chromePath, 'CI requires Chrome for the layout regression');
  await withBrowser(async ({origin, send, evaluate, sleep: wait}) => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.navigate', { url: `${origin}/features.html` });
    for (let i = 0; i < 100; i++) {
      if (await evaluate('document.readyState === "complete"')) break;
      await wait(50);
    }
    await evaluate('document.fonts.ready.then(() => true)');
    for (const width of [320, 390, 768, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const layout = await evaluate(`(() => {
        const grid = document.querySelector('.mini-grid');
        return { viewport: innerWidth, client: document.documentElement.clientWidth, page: document.documentElement.scrollWidth, grid: grid.getBoundingClientRect().width,
          cards: [...grid.querySelectorAll('.mini')].map(card => ({ id: card.id, width: card.getBoundingClientRect().width,
            frame: card.querySelector('.demo-host').shadowRoot.querySelector('.yk-frame').getBoundingClientRect().width })) };
      })()`);
      assert.equal(layout.cards.length, 32);
      assert.equal(layout.viewport, width, 'Chrome applied the requested viewport');
      assert.ok(layout.page <= layout.client + 1, `${width}px viewport: page is ${layout.page}px, client is ${layout.client}px`);
      for (const card of layout.cards) {
        assert.ok(card.width <= layout.grid + 1, `${card.id} fits grid at ${width}px`);
        assert.ok(card.frame <= card.width + 1, `${card.id} demo fits its card at ${width}px`);
      }
      if (width === 1440) assert.ok(layout.cards[0].width < layout.grid / 2, 'desktop keeps two columns');
      if (process.env.SCREENSHOT_DIR && [390, 1440].includes(width)) {
        await evaluate("document.querySelector('.more-features').scrollIntoView({behavior:'instant'})");
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
        await writeFile(join(process.env.SCREENSHOT_DIR, `features-grid-${width}.png`), Buffer.from(data, 'base64'));
      }
    }
  });
});
