import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { withBrowser, chromePath } from './browser.mjs';

const pub = new URL('../public/', import.meta.url);
const pages = (dir) => readdirSync(new URL(dir, pub)).filter(f => f.endsWith('.html'))
  .filter(f => readFileSync(new URL(dir + f, pub), 'utf8').includes('<header class="site-header'))
  .map(f => `/${dir}${f.slice(0, -5)}`.replace(/^\/index$/, '/'));
const PAGES = [...pages(''), ...pages('docs/'), ...pages('blog/'), ...pages('handbook/')];

// What the header shows: each visible control's box, and the boxes of the open menu's links.
const MEASURE = `(() => {
  const header = document.querySelector('.site-header');
  const box = e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30) || e.tagName, top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; };
  const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const targets = [...header.querySelectorAll('a, summary')].filter(e => shown(e) && !e.closest('.nav-menu nav'));
  const menu = header.querySelector('.nav-menu');
  if (menu) menu.open = true;
  const items = menu && shown(menu) ? [...menu.querySelectorAll('nav a')].filter(shown).map(box) : [];
  if (menu) menu.open = false;
  return { width: document.documentElement.clientWidth, targets: targets.map(box), items, links: [...header.querySelectorAll('a')].map(a => a.getAttribute('href')) };
})()`;

test('the header is one row of 44px targets on a phone, with every link in its menu', { skip: !chromePath, timeout: 120000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    const wrong = [];
    for (const page of PAGES) {
      await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
      await send('Page.navigate', { url: origin + page });
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`location.pathname === '${page}' && document.readyState === 'complete'`)) break;
        await sleep(50);
      }
      assert.equal(await evaluate('location.pathname'), page, `${page} loaded`);
      await evaluate('document.fonts.ready.then(() => true)');
      for (const width of [390, 360, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true });
        const m = await evaluate(MEASURE);
        const at = `${page} at ${width}`;
        assert.equal(m.width, width, 'Chrome applied the phone width');
        const top = Math.max(...m.targets.map(t => t.top)), bottom = Math.min(...m.targets.map(t => t.bottom));
        if (top >= bottom) wrong.push(`${at}: the header takes more than one row (${m.targets.map(t => `${t.name}@${Math.round(t.top)}`).join(', ')})`);
        for (const t of [...m.targets, ...m.items]) if (t.height < 44) wrong.push(`${at}: ${t.name} is ${t.height}px tall`);
        for (const t of [...m.targets, ...m.items]) if (t.right > width || t.left < 0) wrong.push(`${at}: ${t.name} is off the screen`);
        // Each place the wide header links to is reachable on a phone: shown, or in the menu.
        const reach = new Set([...m.targets, ...m.items].map(t => t.name));
        for (const name of ['Features', 'Docs', 'Handbook', 'Blog', 'GitHub', 'Changelog', 'Sign in', 'Sign up']) if (!reach.has(name)) wrong.push(`${at}: no ${name}`);
      }
      // Tablet widths keep one row too: the menu until the full nav fits beside the logo.
      for (const width of [720, 820, 1024, 1200]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        const middles = (await evaluate(MEASURE)).targets.map(t => (t.top + t.bottom) / 2);
        if (Math.max(...middles) - Math.min(...middles) > 4) wrong.push(`${page} at ${width}: the header takes more than one row`);
      }
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      const wide = await evaluate(MEASURE);
      if (wide.items.length) wrong.push(`${page} at 1280: the menu shows`);
      const names = wide.targets.map(t => t.name);
      for (const name of ['Features', 'Docs', 'Handbook', 'Blog', 'Changelog', 'Sign in', 'Sign up']) if (!names.includes(name)) wrong.push(`${page} at 1280: no ${name} in the nav`);
    }
    assert.deepEqual(wrong, []);
  });
});

// What account links the header shows, wide and in the phone menu.
const ACCOUNT = `(() => {
  const shown = e => e.getClientRects().length > 0;
  const menu = document.querySelector('.nav-menu'); if (menu) menu.open = true;
  const pick = sel => [...document.querySelectorAll(sel)].filter(shown).map(a => a.textContent.trim() + ' ' + a.getAttribute('href'))
    .filter(s => /^(Sign in|Sign up|Open Yoke) /.test(s));
  const out = { wide: pick('.site-header > nav a'), menu: pick('.nav-menu nav a') };
  if (menu) menu.open = false;
  return out;
})()`;

test('the header offers Sign in and Sign up, and Open Yoke once Clerk says the visitor is signed in', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    const signedOut = ['Sign in /sign-in#log-in', 'Sign up /sign-up'], signedIn = ['Open Yoke https://app.yoke.is/'];
    const look = async (width, mobile) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile });
      await send('Page.navigate', { url: origin + '/' });
      for (let i = 0; i < 100 && !(await evaluate(`document.readyState === 'complete'`)); i++) await sleep(50);
      return evaluate(ACCOUNT);
    };
    await send('Network.enable');
    for (const [cookie, links] of [[null, signedOut], ['0', signedOut], ['1766092800', signedIn]]) {
      await send('Network.clearBrowserCookies');
      if (cookie) await send('Network.setCookie', { name: '__client_uat', value: cookie, url: origin });
      assert.deepEqual(await look(1280, false), { wide: links, menu: [] }, `wide, __client_uat=${cookie}`);
      assert.deepEqual(await look(390, true), { wide: [], menu: links }, `phone, __client_uat=${cookie}`);
    }
  });
});

// Arial Black is one of the widest fonts a visitor may have. Whatever font this computer has instead is spaced until this
// text is as wide as Arial Black makes it, so the header measures the same everywhere, and a longer header measures longer.
const SAMPLE = 'Features Docs Handbook Blog GitHub Get Yoke for Mac Changelog Sign in Sign up', ARIAL_BLACK_WIDTH = 673;
test('the home header keeps one row, inside the screen, in a very wide font', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    await send('Page.navigate', { url: origin + '/' });
    for (let i = 0; i < 100 && !await evaluate(`location.pathname === '/' && document.readyState === 'complete'`); i++) await sleep(50);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate('document.documentElement.clientWidth'), 320);
    const lines = await evaluate(`(() => { const r = document.createRange(); r.selectNodeContents([...document.querySelector('.site-header > nav .nav-cta').childNodes].at(-1)); return new Set([...r.getClientRects()].map(b => b.top)).size; })()`);
    assert.equal(lines, 1, 'the download link keeps one line on the narrowest phone in the usual font');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 800, deviceScaleFactor: 1, mobile: false });
    const sample = await evaluate(`(() => { const s = document.documentElement.style, header = document.querySelector('.site-header');
      for (const v of ['--text', '--display']) s.setProperty(v, '"Arial Black", sans-serif');
      const probe = document.createElement('span'); probe.textContent = ${JSON.stringify(SAMPLE)};
      probe.style.cssText = 'position:absolute;white-space:nowrap;font-size:15px;font-weight:500'; header.append(probe);
      const width = px => { header.style.letterSpacing = px + 'px'; return probe.getBoundingClientRect().width; };
      const plain = width(0), spaced = width((${ARIAL_BLACK_WIDTH} - plain) / (width(1) - plain));
      probe.remove(); return { plain, spaced }; })()`);
    assert.ok(Math.abs(sample.spaced - ARIAL_BLACK_WIDTH) < 3, `the sample is ${sample.spaced}px wide`);
    const wrong = [];
    for (const width of [320, 340, 360, 390, 720, 1024, 1159, 1160, 1199, 1200, 1280, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: width < 500 });
      const { targets } = await evaluate(MEASURE), edge = await evaluate('document.documentElement.clientWidth');
      const middles = targets.map(t => (t.top + t.bottom) / 2);
      if (Math.max(...middles) - Math.min(...middles) > 4) wrong.push(`${width}: more than one row`);
      for (const t of targets) if (t.right > edge || t.left < 0) wrong.push(`${width}: ${t.name} is off the screen`);
    }
    assert.deepEqual(wrong, []);
  });
});
