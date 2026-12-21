import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { withBrowser, chromePath } from './browser.mjs';

const PAGES = ['docs', ...readdirSync(new URL('../public/docs/', import.meta.url)).filter(f => f.endsWith('.html')).map(f => `docs/${f.slice(0, -5)}`)];

test('no docs page is wider than a phone, at any reader level', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    const wide = [];
    for (const page of PAGES) {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
      await send('Page.navigate', { url: `${origin}/${page}` });
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`location.pathname === '/${page}' && document.readyState === 'complete'`)) break;
        await sleep(50);
      }
      await evaluate('document.fonts.ready.then(() => true)');
      for (const width of [390, 360, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: true });
        // Pages use each phone's own font. Verdana stands in for a wide one, so a run on a Mac sees what others would.
        for (const font of ['', 'Verdana, sans-serif']) for (const level of ['novice', 'builder', 'engineer']) {
          // A phone's innerWidth grows to fit content that is too wide, so only clientWidth can show it.
          const m = await evaluate(`(() => {
            const root = document.documentElement; root.dataset.doclevel = '${level}';
            for (const name of ['--text', '--display']) root.style.setProperty(name, '${font}');
            const over = e => e.getClientRects().length && e.getBoundingClientRect().right > root.clientWidth + 1;
            return { client: root.clientWidth, page: root.scrollWidth, title: document.querySelector('h1')?.textContent,
              by: [...document.querySelectorAll('.docs-prose *')].filter(e => over(e) && ![...e.children].some(over)).slice(0, 3).map(e => e.textContent.trim().slice(0, 60)) };
          })()`);
          assert.ok(m.title, `${page} loaded`);
          assert.equal(m.client, width, 'Chrome applied the phone width');
          if (m.page > m.client) wide.push(`${page} ${level}${font && ' in a wide font'}: ${m.page}px on a ${width}px phone (${m.by.join(' | ')})`);
        }
      }
    }
    assert.deepEqual(wide, []);
  });
});

test('on a phone, each docs page starts on the first screen and its section links sit in one row', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep, tab }) => {
    const late = [];
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    for (const page of PAGES) {
      await send('Page.navigate', { url: `${origin}/${page}` });
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`location.pathname === '/${page}' && document.readyState === 'complete'`)) break;
        await sleep(50);
      }
      await evaluate('document.fonts.ready.then(() => true)');
      const m = await evaluate(`(() => {
        const nav = document.querySelector('.docs-nav ul'), here = nav.querySelector('[aria-current="page"]');
        if (!here) return { missing: true };
        const rows = new Set([...nav.querySelectorAll('a')].map(a => Math.round(a.getBoundingClientRect().top)));
        const box = nav.getBoundingClientRect(), at = here.getBoundingClientRect();
        const end = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 1;
        return { h1: document.querySelector('h1').getBoundingClientRect().top, rows: rows.size,
          shown: at.left >= box.left - 1 && at.right <= box.right + 1, page: document.documentElement.scrollWidth,
          fade: nav.classList.contains('more-after') === !end && nav.classList.contains('more-before') === nav.scrollLeft > 1 };
      })()`);
      if (m.missing) { late.push(`${page}: no section link marked as this page`); continue; }
      if (m.h1 > 844 - 40) late.push(`${page}: heading at ${Math.round(m.h1)}px`);
      if (m.rows !== 1) late.push(`${page}: section links in ${m.rows} rows`);
      if (!m.shown) late.push(`${page}: its own section link is scrolled out of view`);
      if (!m.fade) late.push(`${page}: an edge fades with nothing more that way, or doesn't with more`);
      if (m.page > 390) late.push(`${page}: ${m.page}px wide`);

      // Tab from the control before the row through every section link, then Shift+Tab back to the first.
      const links = await evaluate(`(() => {
        const row = [...document.querySelectorAll('.docs-nav a')]; row[0].focus();
        return row.map(a => a.textContent.trim());
      })()`);
      await tab(1, { back: true });
      const stops = [...await tab(links.length), ...await tab(links.length - 1, { back: true })];
      assert.deepEqual(stops.map(s => s.text), [...links, ...links.slice(0, -1).reverse()], `${page}: Tab goes through the section links`);
      for (const s of stops) {
        // An edge with more beyond it fades over 32px (docs.css), so a link there is not fully in view.
        if (s.left < (s.before ? 32 : 0) - 1 || s.right > s.width - (s.after ? 32 : 0) + 1) late.push(`${page}: "${s.text}" is focused at ${Math.round(s.left)} to ${Math.round(s.right)}px of a ${s.width}px row`);
      }
      if (await evaluate('scrollY')) late.push(`${page}: Tab in the section links scrolled the page`);

      // A mouse press on a link cut off at the edge focuses it too, and leaves the row where it is.
      const cut = await evaluate(`(() => {
        const row = document.querySelector('.docs-nav ul'), edge = row.getBoundingClientRect().right; row.scrollLeft = 0;
        const box = [...row.querySelectorAll('a')].map(a => a.getBoundingClientRect()).find(b => b.left < edge - 8 && b.right > edge);
        row.addEventListener('click', e => e.preventDefault());
        return box && { x: (box.left + edge) / 2, y: box.top + box.height / 2 };
      })()`);
      assert.ok(cut, `${page}: a section link is cut off at the row's edge`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...cut, button: 'left', clickCount: 1 });
      const pressed = await evaluate(`({ link: document.activeElement.matches('.docs-nav a'), at: document.querySelector('.docs-nav ul').scrollLeft })`);
      assert.deepEqual(pressed, { link: true, at: 0 }, `${page}: pressing a cut-off section link`);
    }
    assert.deepEqual(late, []);
  });
});
