import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {after, beforeEach, test} from 'node:test';
import {daysEnding} from '../analytics/numbers.js';
import {chromePath, withBrowser} from './browser.mjs';

const KEY = 'phx_test_read_key';
const env = {POSTHOG_READ_KEY: KEY, POSTHOG_PROJECT_ID: '42'};
const NOW = Date.parse('2026-12-31T20:00:00Z');
const YESTERDAY = '2026-12-30';
const realFetch = globalThis.fetch, realError = console.error;
let asked, logged, fresh = 0;
after(() => { globalThis.fetch = realFetch; console.error = realError; });
beforeEach(() => { asked = []; logged = []; console.error = (...a) => logged.push(a.join(' ')); });

// Each load has its own memory of totals, as a Worker just started has.
const worker = async () => (await import(`../analytics/worker.js?${++fresh}`)).handle;
const get = (path, init) => new Request(`https://page.example${path}`, init);

const week = daysEnding(NOW, 8);
const ROWS = {
  visitors: week.map((d, i) => [d, i === 7 ? 15 : 8, i === 7 ? 30 : 20]),
  pathname: [['/', 50], ['/<script>alert(1)</script>', 2]],
  referring_domain: [['"><img src=x onerror=alert(1)>', 3]],
  geoip: [['US', 40], ['<b>', 1]],
  active: [['2026-12-29', 8, 10], [YESTERDAY, 3, 12]],
  version: [['0.1.57', 12], ['0.1.58', 2]],
  features: [['message_sent', 12], ['<i>x', 1]],
  problems: [['update_failed', 2]],
  total: [['2026-12-28', 100], ['2026-12-29', 110], [YESTERDAY, 110], ['2026-12-31', 117]],
  tag: [['v0.1.9', 7, 1], ['v0.1.10', 110, 2]],
  hour: [['2026-12-31 18:00:00', 300, 1, 5], ['2026-12-31 19:00:00', 320, 0, 6]],
};
const kind = (sql) => sql.includes('relay_hour') ? 'hour' : sql.includes('AS total') ? 'total' : sql.includes('AS tag') ? 'tag'
  : sql.includes("'app_feature_used' AND") ? 'features' : sql.includes("'app_problem' AND") ? 'problems' : sql.includes('AS version') ? 'version' : sql.includes('AS active') ? 'active'
  : sql.includes('AS visitors') ? 'visitors' : ['pathname', 'referring_domain', 'geoip'].find((w) => sql.includes(`toString(properties.$${w}`));
/** PostHog's answers: `change` can replace one's rows, or the whole response. */
function posthog(change = () => undefined) {
  globalThis.fetch = async (url, init) => {
    const sql = JSON.parse(init.body).query.query;
    asked.push({url: String(url), init, sql});
    const other = await change(kind(sql), sql);
    return other instanceof Response ? other : Response.json({results: other ?? ROWS[kind(sql)]});
  };
}

test('the totals are read with the key, which is in no answer', async () => {
  posthog();
  const handle = await worker();
  const res = await handle(get('/totals.json?days=7'), env, NOW);
  const text = await res.text(), t = JSON.parse(text);
  assert.ok(asked.length > 5);
  for (const {url, init} of asked) {
    assert.equal(url, 'https://us.posthog.com/api/projects/42/query/');
    assert.equal(init.headers.authorization, `Bearer ${KEY}`);
    assert.equal(init.redirect, 'manual');
  }
  assert.equal(t.day, YESTERDAY);
  assert.deepEqual(t.site.by_day.at(-1), {day: YESTERDAY, visitors: 15, views: 30});
  assert.deepEqual(t.downloads.by_day, [{day: '2026-12-28', downloads: 10}, {day: '2026-12-29', downloads: 0}, {day: YESTERDAY, downloads: 7}]);
  const range = (what) => asked.find(({sql}) => kind(sql) === what).sql;
  assert.match(range('total'), /AND toDate\('2026-12-31'\)/);
  assert.match(range('visitors'), /AND toDate\('2026-12-30'\)/);
  assert.equal(t.downloads.total, 117);
  assert.deepEqual(t.downloads.releases.map((r) => r.tag), ['v0.1.10', 'v0.1.9']);
  const html = await (await handle(get('/?days=7'), env, NOW)).text();
  for (const body of [text, html, await (await handle(get('/style.css'), env, NOW)).text()]) assert.doesNotMatch(body, /phx_|SELECT/);
  assert.match(html, /7 above the 7-day average of 8/);
  assert.match(html, /620 requests, 1 server error in the 2 hours counted, with at most 6 active projects in one/);
});

test('fewer than 5 installs or Macs are never told as a number', async () => {
  posthog();
  const handle = await worker();
  const t = await (await handle(get('/totals.json'), env, NOW)).json();
  assert.deepEqual(t.apps.by_day, [{day: '2026-12-29', installed: 8, active: 10}, {day: YESTERDAY, installed: '<5', active: 12}]);
  // 11 would tell that yesterday had 3.
  assert.equal(t.apps.installed, '9+');
  assert.deepEqual(t.apps.versions, [{name: '0.1.57', n: 12}, {name: '0.1.58', n: '<5'}]);
  assert.deepEqual(t.apps.features, [{name: 'message_sent', n: 12}, {name: '<i>x', n: '<5'}]);
  assert.deepEqual(t.apps.problems, [{name: 'update_failed', n: '<5'}]);
  const html = await (await handle(get('/'), env, NOW)).text();
  assert.match(html, /New Mac installs<\/span> <strong>fewer than 5</);
  assert.match(html, /Message sent<\/th><td class="n">12</);
  assert.match(html, /<p>At least 9 new installs counted/);
});

test('the least number of installs reads as a sentence', async () => {
  for (const [days, said] of [[[[YESTERDAY, 2, 9]], 'At least 1 new install counted'], [[['2026-12-29', 1233, 1300], [YESTERDAY, 2, 9]], 'At least 1,234 new installs counted'], [[[YESTERDAY, 5, 9]], '5 new installs counted']]) {
    posthog((what) => (what === 'active' ? days : undefined));
    assert.ok((await (await (await worker())(get('/'), env, NOW)).text()).includes(`<p>${said}`), said);
  }
});

test('a part PostHog fails says so, shows no numbers, and leaves the rest', async () => {
  posthog((what) => (what === 'visitors' ? new Response(`no: ${KEY}`, {status: 403}) : undefined));
  const handle = await worker();
  const t = await (await handle(get('/totals.json'), env, NOW)).json();
  assert.deepEqual(t.site, {ok: false, error: 'unavailable'});
  assert.equal(t.downloads.ok, true);
  const html = await (await handle(get('/'), env, NOW)).text();
  assert.match(html, /Visitors<\/span> <strong>Not available</);
  assert.match(html, /couldn't be read from PostHog/);
  assert.match(html, /117 downloads of every release/);
  assert.match(logged.join(), /PostHog answered 403/);
  assert.doesNotMatch(html + logged.join(), /phx_/);
});

test("yesterday's downloads aren't told until this morning's total is in", async () => {
  posthog((what) => (what === 'total' ? ROWS.total.slice(0, -1) : undefined));
  const html = await (await (await worker())(get('/'), env, NOW)).text();
  assert.match(html, /Mac app downloads<\/span> <strong>Not counted</);
  // The chart still ends on yesterday, as the visitors' does, with nothing there.
  const ends = [...html.matchAll(/class="from">(.+?)<.*?class="to">(.+?)</g)].map((m) => m.slice(1));
  assert.deepEqual(ends, [['Dec 1', 'Dec 30'], ['Dec 1', 'Dec 30'], ['Dec 1', 'Dec 30']]);
});

test('no download totals are not zero downloads', async () => {
  posthog((what) => (['total', 'tag'].includes(what) ? [] : undefined));
  const handle = await worker();
  assert.equal((await (await handle(get('/totals.json'), env, NOW)).json()).downloads.total, null);
  const html = await (await handle(get('/'), env, NOW)).text();
  assert.doesNotMatch(html, /0 downloads/);
  assert.match(html, /None counted in these days/);
});

test('a day is compared with the seven days before it, or not at all', async () => {
  const totals = daysEnding(NOW, 10).map((d, i) => [d, i * 10]);
  const told = async () => (await (await (await worker())(get('/'), env, NOW)).text()).match(/Mac app downloads<\/span>.*?<\/li>/)[0];
  posthog((what) => (what === 'total' ? [...totals, ['2026-12-31', 105]] : undefined));
  assert.match(await told(), /5 above the 7-day average of 10/);
  posthog((what) => (what === 'total' ? [...totals.toSpliced(5, 1), ['2026-12-31', 105]] : undefined));
  assert.doesNotMatch(await told(), /average/);
});

test('totals are kept for 5 minutes, and a failed read is asked again', async () => {
  let down = true;
  posthog((what) => (down && what === 'hour' ? new Response(null, {status: 500}) : undefined));
  const handle = await worker();
  await handle(get('/'), env, NOW);
  const once = asked.length;
  down = false;
  await handle(get('/'), env, NOW + 1000);
  assert.equal(asked.length, once * 2);
  await handle(get('/totals.json?days=30'), env, NOW + 2000);
  assert.equal(asked.length, once * 2);
  await handle(get('/'), env, NOW + 1000 + 5 * 60_000);
  assert.equal(asked.length, once * 3);
});

test('at most three queries run at once', async () => {
  let running = 0, most = 0;
  posthog(async () => { most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 5)); running--; });
  await (await worker())(get('/'), env, NOW);
  assert.equal(most, 3);
});

test('a request chooses only between 7, 30 and 90 days', async () => {
  posthog();
  for (const [given, days] of [['7', 7], ['90', 90], ['31', 30], ["7' OR 1=1", 30], ['', 30]]) {
    const handle = await worker();
    asked = [];
    assert.equal((await (await handle(get(`/totals.json?days=${encodeURIComponent(given)}`), env, NOW)).json()).days, days);
    assert.ok(asked.every(({sql}) => !sql.includes('1=1')));
  }
});

test('without its keys the page waits and asks PostHog nothing', async () => {
  posthog();
  const handle = await worker();
  for (const some of [{}, {POSTHOG_READ_KEY: KEY}, {POSTHOG_PROJECT_ID: '42'}]) {
    const html = await (await handle(get('/'), some, NOW)).text();
    assert.match(html, /Waiting for the PostHog key/);
    assert.doesNotMatch(html, /<strong>/);
    assert.equal((await handle(get('/totals.json'), some, NOW)).status, 503);
  }
  assert.equal(asked.length, 0);
});

test('names sent by anyone are shown as text, and the page can run no script', async () => {
  posthog();
  const res = await (await worker())(get('/'), env, NOW);
  const html = await res.text();
  assert.doesNotMatch(html, /<script|<img|<i>|<b>\s*</);
  assert.match(html, /&#60;script&#62;alert\(1\)/);
  const policy = res.headers.get('content-security-policy');
  assert.match(policy, /default-src 'none'/);
  assert.doesNotMatch(policy, /script-src|unsafe/);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
});

test('other paths and methods are refused', async () => {
  posthog();
  const handle = await worker();
  assert.equal((await handle(get('/numbers.js'), env, NOW)).status, 404);
  assert.equal((await handle(get('/', {method: 'POST', body: 'x'}), env, NOW)).status, 405);
  assert.equal(await (await handle(get('/', {method: 'HEAD'}), env, NOW)).text(), '');
});

test('days step back from yesterday in Pacific time, over a clock change too', () => {
  assert.deepEqual(daysEnding(Date.parse('2026-11-03T07:30:00Z'), 3), ['2026-10-30', '2026-10-31', '2026-11-01']);
  assert.equal(new Set(daysEnding(Date.parse('2027-03-20T12:00:00Z'), 97)).size, 97);
});

test('no key or project is written in the folder', async () => {
  const config = await readFile(new URL('../analytics/wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"required": \["POSTHOG_READ_KEY", "POSTHOG_PROJECT_ID"\]/);
  assert.doesNotMatch(config, /"vars"|ph[xc]_/);
});

test('the page fits a phone and a desktop, and its columns say their numbers', {skip: !chromePath && 'no Chrome'}, async () => {
  const handle = await worker();
  // Chrome's launcher asks Chrome itself for its page, with the real fetch.
  globalThis.fetch = realFetch;
  await withBrowser(async ({origin, send, evaluate, errors, sleep}) => {
    for (const [width, scheme] of [[390, 'dark'], [1200, 'light']]) {
      await send('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: width < 500});
      await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: scheme}]});
      await send('Page.navigate', {url: `${origin}/analytics?days=7`});
      for (let i = 0; i < 50 && await evaluate('document.readyState !== "complete" || !document.querySelector("svg")'); i++) await sleep(100);
      const seen = await evaluate(`({over: document.documentElement.scrollWidth - innerWidth,
        bars: [...document.querySelector('svg').querySelectorAll('.bar')].map(b => { const r = b.getBoundingClientRect(); return [r.width, r.height]; }),
        told: document.querySelector('svg g:last-of-type title').textContent, paper: getComputedStyle(document.body).backgroundColor})`);
      assert.ok(seen.over <= 0, `${width}px wide scrolls sideways by ${seen.over}`);
      assert.equal(seen.bars.length, 7);
      // A column between two pixels can measure 24.00001 wide.
      assert.ok(seen.bars.every(([w]) => w > 4 && Math.round(w) <= 24), `columns ${seen.bars.map(([w]) => w)} wide`);
      assert.equal(seen.told, 'Wed, Dec 30: 15 visitors');
      assert.equal(seen.paper, scheme === 'dark' ? 'rgb(21, 20, 15)' : 'rgb(255, 255, 255)');
    }
    assert.deepEqual(errors, []);
  }, (request) => {
    // The site's own files answer for / here, so the page is asked for by another name.
    const url = new URL(request.url);
    if (url.pathname === '/analytics') url.pathname = '/';
    posthog();
    return handle(new Request(url), env, NOW);
  });
});
