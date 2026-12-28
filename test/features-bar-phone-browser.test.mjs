import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';

test('on a phone, the Features top bar shows all four tabs inside its frame', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    const cut = [];
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: `${origin}/features` });
    const BAR = `document.querySelector('#build-deploy-shipped .demo-host')?.shadowRoot?.querySelector('.frame-bar')`;
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await evaluate(`location.pathname === '/features' && document.readyState === 'complete' && !!${BAR}`);
      if (!ready) await sleep(50);
    }
    assert.ok(ready, 'the Features page and its top bar loaded');
    await evaluate('document.fonts.ready.then(() => true)');
    for (const width of [390, 360, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: true });
      // Pages use each phone's own font. Verdana stands in for a wide one, so a run on a Mac sees what others would.
      for (const font of ['', 'Verdana, sans-serif']) {
        const m = await evaluate(`(() => {
          const frame = ${BAR};
          for (const name of ['--text', '--display']) frame.style.setProperty(name, '${font}');
          const box = frame.getBoundingClientRect();
          return { client: document.documentElement.clientWidth, left: box.left + frame.clientLeft, right: box.left + frame.clientLeft + frame.clientWidth,
            tabs: [...frame.querySelectorAll('.view-toggle button')].map(b => {
              const at = b.getBoundingClientRect(), word = b.querySelector('.view-word');
              return { name: b.getAttribute('aria-label'), word: word.getClientRects().length ? word.textContent : '', left: at.left, right: at.right };
            }) };
        })()`);
        assert.equal(m.client, width, 'Chrome applied the phone width');
        assert.deepEqual(m.tabs.map(t => t.word), ['Discuss', 'Build', 'Ship', 'Use'], `the tabs keep their names at ${width}px`);
        for (const t of m.tabs) if (t.left < m.left || t.right > m.right) {
          cut.push(`${t.name} at ${width}px${font && ' in a wide font'}: ${Math.round(t.left)} to ${Math.round(t.right)}px in a frame from ${Math.round(m.left)} to ${Math.round(m.right)}px`);
        }
      }
    }
    assert.deepEqual(cut, []);
  });
});
