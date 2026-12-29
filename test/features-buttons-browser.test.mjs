import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withBrowser, chromePath } from './browser.mjs';

/** What the page's demos draw. `buttons`: each button (Refresh is a span on /features) with its demo, its words or
 *  else its label, the contrast of its words with what is painted behind them (null without words), and whether
 *  its demo's frame, or anything in the frame that hides what overflows it, cuts it off. `text`: every element
 *  with words of its own, with their contrast. */
const DRAWN = `(() => {
  const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  // The colors painted over each other, first to last, on white: any CSS color the browser reads, with its alpha.
  const paint = (colors) => {
    ink.fillStyle = '#fff'; ink.fillRect(0, 0, 1, 1);
    for (const c of colors) { ink.fillStyle = c; ink.fillRect(0, 0, 1, 1); }
    return [...ink.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (rgb) => { const [r, g, b] = rgb.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (el) => {
    const behind = [];
    for (let e = el; e; e = e.parentElement ?? e.getRootNode().host) behind.unshift(getComputedStyle(e).backgroundColor);
    const [dark, bright] = [light(paint(behind)), light(paint([...behind, getComputedStyle(el).color]))].sort((x, y) => x - y);
    return (bright + 0.05) / (dark + 0.05);
  };
  const cut = (b) => {
    const frame = b.closest('.yk-frame'), at = b.getBoundingClientRect();
    for (let e = b.parentElement; frame && frame.contains(e); e = e.parentElement) {
      const box = e.getBoundingClientRect(), clips = getComputedStyle(e);
      if ((e === frame || clips.overflowY !== 'visible') && (at.top < box.top - 0.5 || at.bottom > box.bottom + 0.5)) return true;
      if ((e === frame || clips.overflowX !== 'visible') && (at.left < box.left - 0.5 || at.right > box.right + 0.5)) return true;
    }
    return false;
  };
  const words = (e) => e.innerText.trim().replace(/\\s+/g, ' ');
  const drawn = [...document.querySelectorAll('*')].map(h => h.shadowRoot).filter(Boolean).flatMap(root => [...root.querySelectorAll('*:not(style)')])
    .filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible');
  return {
    buttons: drawn.filter(e => e.matches('button, .btn, .deploy-refresh')).map(b => ({ demo: b.getRootNode().host.closest('[id]')?.id,
      words: words(b) || b.ariaLabel, contrast: words(b) ? contrast(b) : null, cut: cut(b) })),
    text: drawn.filter(e => [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.data.trim())).map(e => ({ words: e.textContent.trim().slice(0, 40), contrast: contrast(e) })),
  };
})()`;

// Words this close to the color behind them can't be seen; muted words the app draws on purpose have more.
const blank = (text) => text.filter(t => t.contrast < 2).map(t => `${t.words}: ${t.contrast.toFixed(2)}`);

test('every button in the Features demos is drawn whole and its words can be read, and no words are blank', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    for (const width of [1440, 900, 390]) {   // 900 is the narrowest page with two demos side by side
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
      await send('Page.navigate', { url: `${origin}/features` });
      let ready = false;
      for (let i = 0; i < 200 && !ready; i++) {
        ready = await evaluate(`location.pathname === '/features' && document.readyState === 'complete' && innerWidth === ${width}
          && [...document.querySelectorAll('.demo-host')].every(h => h.shadowRoot && [...h.shadowRoot.querySelectorAll('link')].every(l => l.sheet))`);
        if (!ready) await sleep(50);
      }
      assert.ok(ready, `/features and its demos loaded at ${width}px`);
      const { buttons, text } = await evaluate(DRAWN);
      for (const words of ['Move paused agents', 'Move back', 'Refresh', 'Remove Launch checklist']) assert.ok(buttons.some(b => b.words === words), `${words} is checked at ${width}px`);
      assert.deepEqual(buttons.filter(b => b.cut).map(b => `${b.demo}: ${b.words}`), [], `cut off at ${width}px`);
      assert.deepEqual(buttons.filter(b => b.contrast !== null && b.contrast < 4.5).map(b => `${b.words}: ${b.contrast.toFixed(2)}`), [], `at ${width}px`);
      assert.deepEqual(blank(text), [], `blank at ${width}px`);
    }
  });
});

test('no words in the homepage demo are blank, in any chapter', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    for (const width of [1440, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
      await send('Page.navigate', { url: origin });
      const chapters = `[...document.querySelector('#app-demo')?.shadowRoot?.querySelectorAll('.chapters button') ?? []]`;
      let ready = false;
      for (let i = 0; i < 200 && !ready; i++) {
        ready = await evaluate(`document.readyState === 'complete' && innerWidth === ${width} && ${chapters}.length === 7`);
        if (!ready) await sleep(50);
      }
      assert.ok(ready, `the homepage and its demo loaded at ${width}px`);
      for (let i = 0; i < 7; i++) {
        await evaluate(`${chapters}[${i}].click()`);
        await sleep(300);   // colors that fade in have arrived
        const { text } = await evaluate(DRAWN);
        assert.ok(text.length > 20, `chapter ${i + 1} is drawn at ${width}px`);
        assert.deepEqual(blank(text), [], `chapter ${i + 1} at ${width}px`);
      }
    }
  });
});

test('a card opened on the Board demo scrolls to its last message, with its title in place', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: `${origin}/features` });
    const board = `[...document.querySelectorAll('.demo-host')].map(h => h.shadowRoot?.querySelector('[data-demo="board"]')).find(Boolean)`;
    let open = false;
    for (let i = 0; i < 200 && !open; i++) {
      open = await evaluate(`(() => { const b = document.readyState === 'complete' && ${board}; b && b.querySelector('[data-card="srch-44"]').click(); return !!b && !!b.querySelector('.drawer .discussion-line'); })()`);
      if (!open) await sleep(50);
    }
    assert.ok(open, 'the card opened');
    const seen = await evaluate(`(() => {
      const drawer = ${board}.querySelector('.drawer'), box = drawer.getBoundingClientRect();
      const last = [...drawer.querySelectorAll('.discussion-line')].at(-1), title = drawer.querySelector('h2');
      // Longer than any window, so the end is out of view until something scrolls.
      last.querySelector('.text').textContent = 'word '.repeat(400);
      const before = title.getBoundingClientRect().top;
      for (const e of drawer.querySelectorAll('*')) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight;
      return { past: last.getBoundingClientRect().bottom - box.bottom, moved: title.getBoundingClientRect().top - before };
    })()`);
    assert.ok(seen.past <= 1, `the last message ends ${seen.past}px below the panel`);
    assert.equal(seen.moved, 0, 'the title stays');
  });
});
