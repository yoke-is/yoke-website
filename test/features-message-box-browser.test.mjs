import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';

const TOOLS = ['Attach a file', 'Take a screenshot', 'Draw on a canvas', 'Terminal', 'Emoji'];
const FRAMES = `[...document.querySelectorAll('.demo-host')].map(h => h.shadowRoot?.querySelector('.yk-frame')).filter(Boolean)`;

/** Opens /features at `width` and waits for its demos and their stylesheets. */
async function open({ origin, send, evaluate, sleep }, width) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
  await send('Page.navigate', { url: `${origin}/features` });
  for (let i = 0; i < 200; i++) {
    if (await evaluate(`location.pathname === '/features' && document.readyState === 'complete' && innerWidth === ${width} && ${FRAMES}.length > 0
      && ${FRAMES}.every(f => [...f.getRootNode().querySelectorAll('link')].every(l => l.sheet))`)) return;
    await sleep(50);
  }
  assert.fail(`/features and its demos didn't load at ${width}px`);
}

test('every message box on the Features page has the app\'s tools, the smiley last, inside its frame', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (page) => {
    for (const width of [1440, 390]) {
      await open(page, width);
      const boxes = await page.evaluate(`${FRAMES}.flatMap(f => [...f.querySelectorAll('.vc-box')].map(b => {
        const frame = f.getBoundingClientRect();
        return { words: b.querySelector('.vc-text').value ?? 'voice', tools: [...b.querySelectorAll('.vc-tools > .vc-tool')].map(t => t.title),
          cut: [...b.querySelectorAll('.vc-tool, .vc-send')].filter(t => { const r = t.getBoundingClientRect(); return !r.width || r.left < frame.left || r.right > frame.right || r.bottom > frame.bottom; }).length };
      }))`);
      assert.deepEqual(boxes, ['voice', 'voice', 'Can you turn these into tasks?', 'Why are these out of order?'].map(words => ({ words, tools: TOOLS, cut: 0 })), `at ${width}px`);
    }
  });
});

test('the middle mode button reads "[Fn] to talk" in every demo, with the key as a pill and nothing cut off', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (page) => {
    for (const width of [1440, 390]) {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await open(page, width);
      // The hero's message box shows only in its chat chapters.
      await page.evaluate(`document.querySelector('#app-demo').shadowRoot.querySelectorAll('.chapters button')[1].click()`);
      const buttons = await page.evaluate(`[...document.querySelectorAll('*')].map(h => h.shadowRoot).filter(Boolean).flatMap(r => [...r.querySelectorAll('.vc-modes')]).map(m => {
        const b = m.querySelector('[data-mode="ptt"]'), key = b.querySelector('kbd.talk-key'), box = m.closest('.vc-box').getBoundingClientRect();
        return { words: b.textContent, key: key?.textContent, name: b.getAttribute('aria-label'), pill: key && getComputedStyle(key).borderRadius,
          fits: [...m.children].every(c => { const r = c.getBoundingClientRect(); return r.width && r.left >= box.left && r.right <= box.right && c.scrollWidth <= c.clientWidth && c.offsetHeight < 34; }) };
      })`);
      const button = { words: 'Fn to talk', key: 'Fn', name: 'Push to talk: choose it, then hold Fn to talk', pill: '4px', fits: true };
      assert.deepEqual(buttons, [button, button, button, button, button], `at ${width}px`);
      // Chosen, it says what the app's says.
      const chosen = await page.evaluate(`(() => {
        const f = ${FRAMES}.find(f => f.matches('.frame-voice')), b = f.querySelector('[data-mode="ptt"]'), names = [];
        b.click(); names.push(b.getAttribute('aria-label'), f.querySelector('.vc-text').dataset.placeholder);
        f.querySelector('[data-mode="send"]').click(); names.push(b.getAttribute('aria-label'));
        return names;
      })()`);
      assert.deepEqual(chosen, ['Push to talk: hold Fn to talk', 'Hold the button and speak', 'Push to talk: choose it, then hold Fn to talk']);
    }
  });
});

test('in Push to talk, the voice demo\'s status line reads "[Fn] to talk" with the key as a pill, before and after a hold', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (page) => {
    for (const width of [1440, 390]) {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await open(page, width);
      const lines = await page.evaluate(`(() => {
        const f = ${FRAMES}.find(f => f.matches('.frame-voice')), b = f.querySelector('[data-mode="ptt"]'), bar = f.querySelector('.vc-listen');
        const line = () => { const c = f.querySelector('.vc-caption'), key = c.querySelector('kbd.talk-key'), r = c.getBoundingClientRect(), box = bar.getBoundingClientRect();
          return { words: c.textContent, key: key?.textContent, pill: key && getComputedStyle(key).borderRadius, fits: r.width > 0 && r.left >= box.left && r.right <= box.right }; };
        b.click();
        const chosen = line();
        b.dispatchEvent(new PointerEvent('pointerdown'));
        const holding = f.querySelector('.vc-caption').textContent;
        b.dispatchEvent(new PointerEvent('pointerup'));
        return { chosen, holding, after: line() };
      })()`);
      const idle = { words: 'Fn to talk', key: 'Fn', pill: '4px', fits: true };
      assert.deepEqual(lines, { chosen: idle, holding: 'Hearing you', after: idle }, `at ${width}px`);
    }
  });
});

test('in the voice demo, a press on the talk button shorter than the app\'s 300 ms sends nothing', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (page) => {
    for (const width of [1440, 390]) {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await open(page, width);
      // The page's clock is set by hand, so a slow machine can't turn a short press into a long one.
      const sent = await page.evaluate(`(() => {
        const f = ${FRAMES}.find(f => f.matches('.frame-voice')), b = f.querySelector('[data-mode="ptt"]'), real = Date.now;
        let now = real();
        Date.now = () => now;
        b.click();
        const press = (ms) => {
          const before = f.querySelectorAll('.voice-thread .msg.me').length;
          b.dispatchEvent(new PointerEvent('pointerdown'));
          now += ms;
          b.dispatchEvent(new PointerEvent('pointerup'));
          return { ms, sent: f.querySelectorAll('.voice-thread .msg.me').length - before, draft: f.querySelector('.vc-text').textContent, mic: b.dataset.mic ?? 'off' };
        };
        const presses = [press(60), press(299), press(300)];
        Date.now = real;
        return presses;
      })()`);
      const after = { draft: '', mic: 'off' };
      assert.deepEqual(sent, [{ ms: 60, sent: 0, ...after }, { ms: 299, sent: 0, ...after }, { ms: 300, sent: 1, ...after }], `at ${width}px`);
    }
  });
});

test('on a phone, the line under a message with replies takes at most two lines', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (page) => {
    await open(page, 390);
    // Pages use each phone's own font. Verdana stands in for a wide one.
    for (const font of ['', 'Verdana, sans-serif']) {
      const bars = await page.evaluate(`(() => {
        const frame = ${FRAMES}.find(f => f.matches('.frame-reply'));
        frame.style.setProperty('--text', '${font}');
        return [...frame.querySelectorAll('.thread-bar')].map(bar => {
          const middles = [...bar.children].flatMap(part => { const r = document.createRange(); r.selectNodeContents(part); return [...r.getClientRects()].map(q => (q.top + q.bottom) / 2); }).sort((a, b) => a - b);
          return { lines: middles.filter((y, i) => !i || y - middles[i - 1] > 8).length, spills: bar.scrollWidth > bar.clientWidth };
        });
      })()`);
      assert.equal(bars.length, 2);
      for (const bar of bars) assert.ok(bar.lines <= 2 && !bar.spills, `${bar.lines} lines${font && ' in a wide font'}${bar.spills ? ', past its edge' : ''}`);
    }
  });
});

test('on a phone, the voice demo shows a whole message and its reply above the message box', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (page) => {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await open(page, 390);
    const FRAME = `${FRAMES}.find(f => f.matches('.frame-voice'))`;
    await page.evaluate(`${FRAME}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
    let seen;
    for (let i = 0; i < 300; i++) {
      seen = await page.evaluate(`(() => {
        const thread = ${FRAME}.querySelector('.thread').getBoundingClientRect(), said = [...${FRAME}.querySelectorAll('.voice-thread > .msg')];
        return { count: said.length, above: said.length ? Math.round(thread.top - said[0].getBoundingClientRect().top) : 0, below: said.length ? Math.round(said.at(-1).getBoundingClientRect().bottom - thread.bottom) : 0 };
      })()`);
      if (seen.count >= 2) break;
      await page.sleep(100);
    }
    assert.equal(seen.count, 2, 'a message and its reply');
    assert.ok(seen.above <= 0 && seen.below <= 0, `cut off by ${seen.above}px above, ${seen.below}px below`);
  });
});
