// Every heading a page shows has an id of its own and a button that copies the link to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { withBrowser, chromePath } from './browser.mjs';
import { d1 } from './d1.mjs';
import worker from '../src/worker.js';
import { JOIN_HTML } from '../src/join.js';
import { pageOf, renderPage, validEntry, viewOf } from '../src/changelog.js';

if (process.env.CI && !chromePath) throw new Error('CI requires Chrome for the heading link checks');

const pub = new URL('../public/', import.meta.url);
const files = readdirSync(pub, { recursive: true }).filter((f) => f.endsWith('.html')).sort();
const pathOf = (f) => `/${f.replace(/\.html$/, '').replace(/(^|\/)index$/, '')}`.replace(/(.)\/$/, '$1');

// 120 changes an hour apart, with a release under the newest ten and one under the newest thirty, so the
// older one's sections run on to the next pages.
const START = Date.parse('2026-12-20T12:00:00Z'), areas = ['board', 'chat', 'voice'];
const entries = Array.from({ length: 120 }, (_, i) => validEntry({ sha: (i + 256).toString(16).padStart(7, 'a').padEnd(40, '0'), title: `Change ${i}`, summary: 'What changed.',
  shippedAt: new Date(START - i * 3_600_000).toISOString(), changeType: i % 5 ? 'feature' : 'bug_fix', categories: [areas[i % 3]] }));
const release = (tag, i) => ({ tag, name: tag, date: new Date(START - i * 3_600_000 + 1).toISOString(), published: new Date(START - i * 3_600_000 + 1).toISOString() });
const releases = [release('v0.2.0', 10), release('v0.1.0', 30)];
const env = { DB: d1(['0002_releases_cache.sql', '0006_changelog_entries.sql', '0024_changelog_credits.sql']), CHANGELOG_TOKEN: 't'.repeat(40), TRUSTED_ISSUERS: 'https://clerk.yoke.is' };
const post = async (path, body) => {
  const res = await worker.fetch(new Request(`https://yoke.is${path}`, { method: 'POST', headers: { authorization: `Bearer ${env.CHANGELOG_TOKEN}` }, body: JSON.stringify(body) }), env);
  assert.equal(res.status, 200, path);
};
const by = (i) => [i % 2 ? { id: 'gh-11', login: 'Ada' } : { id: 'gh-12', login: 'bo' }];
for (const part of [entries.slice(0, 60), entries.slice(60)]) {
  await post('/api/changelog/entries', { entries: part });
  await post('/api/changelog/credits', { rule: 'r1', credits: part.map((e, i) => ({ sha: e.sha, contributors: by(i) })) });
}
env.DB.db.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, ?, '9999-01-01T00:00:00Z')").run(JSON.stringify(releases));

const MADE = ['/changelog', '/contributors', '/admin', '/support/mine'];   // by the Worker
const pages = [...await Promise.all(files.map(async (f) => [pathOf(f), readFileSync(new URL(f, pub), 'utf8')])),
  ...await Promise.all(MADE.map(async (p) => [p, await (await worker.fetch(new Request(`https://yoke.is${p}`), env, {})).text()])), ['/join', JOIN_HTML]];

// The page's own headings: not a product demo's, nor one only screen readers get, nor the support
// queue's, which names whichever ticket is open.
const own = (html) => [...html.replace(/<template[\s\S]*?<\/template>|<!--[\s\S]*?-->/g, '').matchAll(/<h([2-6])\b([^>]*)>/g)].map((m) => m[2])
  .filter((at) => !/role="presentation"|visually-hidden|id="ticket-subject"/.test(at));
const twice = (list) => [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];
const idsIn = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

test('headings: every page is read, those the Worker makes too', () => {
  assert.ok(files.length > 15, `${files.length} pages`);
  for (const [path, html] of pages) assert.match(html, /<h1\b/, path);
  for (const path of ['/', '/features', '/docs', '/docs/agents', '/terms', '/blog', '/app-tour', '/changelog', '/contributors']) assert.ok(own(pages.find(([p]) => p === path)[1]).length, `${path} has headings`);
});

for (const [path, html] of pages) {
  test(`${path}: every heading has an id of its own, and the page loads the link script`, () => {
    const heads = own(html);
    assert.deepEqual(heads.filter((at) => !/\sid="[a-z][\w.-]*"/.test(at)), [], 'headings without a readable id');
    assert.deepEqual(twice(idsIn(html.replace(/<template[\s\S]*?<\/template>/g, ''))), [], 'ids used twice');
    assert.equal(html.includes('<script type="module" src="/heading-links.mjs"></script>'), heads.length > 0);
  });
}

const headsOf = (list, tags, query) => [...renderPage(list, tags, START, viewOf(new URLSearchParams(query))).matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);

test('changelog: section ids differ over all its pages, and each opens the page that holds its change', () => {
  const all = ['page=1', 'page=2', 'page=3'].map((q) => headsOf(entries, releases, q));
  assert.ok(all.every((ids) => ids.length >= 4));
  assert.deepEqual(twice(all.flat()), [], 'all three pages on screen together');
  const pageFor = (list, item) => pageOf(list, releases, viewOf(new URLSearchParams({ item }))).page;
  all.forEach((ids, i) => ids.forEach((id) => assert.equal(pageFor(entries, id), i + 1, id)));
  assert.equal(pageFor(entries, 'board-fffffff'), 1, 'a change no one knows');
});

test('changelog: a section keeps its id when newer changes come in above it and when it is released', () => {
  const unreleased = headsOf(entries.slice(0, 10), [], '');
  assert.equal(unreleased.length, 4);
  const newer = validEntry({ sha: 'e'.repeat(40), title: 'Newer', summary: 'S', shippedAt: new Date(START + 3_600_000).toISOString(), changeType: 'feature', categories: ['board'] });
  assert.deepEqual(headsOf([newer, ...entries.slice(0, 10)], [], '').sort(), unreleased.toSorted());
  const shipped = headsOf([newer, ...entries.slice(0, 10)], [release('v0.3.0', 0)], '');
  assert.deepEqual(shipped, ['board-eeeeeee', ...unreleased]);
});

const PLACES = `[...document.querySelectorAll('h2,h3,h4')].filter(h=>h.getAttribute('role')!=='presentation'&&!h.classList.contains('visually-hidden')&&h.id!=='ticket-subject')`;
const serve = (request) => (/^\/(changelog|contributors)$/.test(new URL(request.url).pathname) ? worker.fetch(request, env) : new Response(null, { status: 404 }));
// A page asked while it is being left has no answer yet.
const leaving = (e) => { if (!/navigated or closed|Not attached to an active page|context was destroyed/.test(e.message)) throw e; };
const until = async ({ evaluate, sleep }, expr) => { for (let n = 0; n < 200; n++) { if (await evaluate(expr).catch(leaving)) return; await sleep(30); } throw new Error(`never: ${expr}`); };
async function open(b, path, width = 1440) {
  await b.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.send('Page.navigate', { url: b.origin + path });
  await until(b, `location.href===${JSON.stringify(b.origin + path)}&&document.readyState==='complete'`);
  await b.evaluate(`window.copied=[];navigator.clipboard.writeText=async t=>{copied.push(t)};document.documentElement.style.scrollBehavior='auto';document.fonts.ready.then(()=>true)`);
}

test('every heading has a button that copies a link to it, and the button never moves the text or widens the page', { skip: !chromePath, timeout: 240000 }, async () => {
  await withBrowser(async (b) => {
    for (const [path, html] of pages) {
      if (!own(html).length) continue;
      await open(b, path);
      const got = await b.evaluate(`(async()=>{const wrong=[],places=${PLACES};
        const box=()=>places.map(h=>h.getBoundingClientRect().height);
        for(const h of places){const all=h.querySelectorAll('.section-copy');if(all.length!==1){wrong.push(h.id+' has '+all.length+' buttons');continue;}
          if(all[0].getAttribute('aria-label')!=='Copy link to '+document.getElementById(h.id+'-label')?.textContent.trim())wrong.push(h.id+' is labelled '+all[0].getAttribute('aria-label'));
          copied.length=0;all[0].click();await 0;const url=new URL(copied[0]);const to=document.getElementById(decodeURIComponent(url.hash.slice(1)));
          if(url.origin+url.pathname.replace(/\\/$/,'')!==location.origin+location.pathname.replace(/\\/$/,'')||url.search||!to||!(to===h||to.contains(h)))wrong.push(h.id+' copies '+copied[0]);}
        const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);for(const id of new Set(ids.filter((x,i)=>ids.indexOf(x)!==i)))wrong.push('id used twice: '+id);
        for(const s of document.querySelectorAll('.section-copy-status'))s.textContent='';
        const wide=document.documentElement.scrollWidth-innerWidth,on=box();
        const style=document.createElement('style');style.textContent='.section-copy{display:none!important}';document.head.append(style);
        const off=box();style.remove();
        if(matchMedia('(hover: hover)').matches)places.forEach((h,i)=>{if(Math.abs(on[i]-off[i])>.5)wrong.push(h.id+' is '+on[i]+'px tall, '+off[i]+' without the button');});
        if(wide>0)wrong.push('the page is '+wide+'px too wide');
        return{n:places.length,wrong};})()`);
      assert.deepEqual(got.wrong, [], path);
      assert.ok(got.n > 0, path);
      for (const width of [800, 390, 320]) {
        await b.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        assert.ok(await b.evaluate('document.documentElement.scrollWidth<=innerWidth'), `${path} fits ${width}px`);
      }
    }
    assert.deepEqual(b.errors, []);
  }, serve);
});

test('at any width, even narrower than a word, the button sits after the last word and adds no line', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (b) => {
    for (const path of ['/', '/features', '/docs/chat-and-board']) {
      await open(b, path);
      const wrong = await b.evaluate(`(()=>{const wrong=[];for(const h of ${PLACES}){const button=h.querySelector('.section-copy'),words=document.createRange();words.selectNodeContents(h.firstElementChild);
        for(let w=60;w<700;w+=16){h.style.width=w+'px';const on=h.getBoundingClientRect().height,last=[...words.getClientRects()].at(-1),r=button.getBoundingClientRect();
          button.style.display='none';const off=h.getBoundingClientRect().height;button.style.display='';
          if(Math.abs(on-off)>.5||Math.abs(r.left-last.right)>2||Math.abs(r.top+r.height/2-last.top-last.height/2)>2)wrong.push([h.id,w,on-off,r.left-last.right]);}
        h.style.width='';}return wrong.slice(0,5);})()`);
      assert.deepEqual(wrong, [], path);
    }
  }, serve);
});

test('pointing at a heading shows its button, pressing it copies the link, and the keyboard reaches it', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (b) => {
    for (const [path, id, link] of [['/docs', 'levels', '/docs#levels'], ['/', 'beads', '/#beads'], ['/features', 'f-voice', '/features#voice']]) {
      await open(b, path);
      const heading = path === '/docs' ? await b.evaluate(`document.querySelector('.docs-prose h2').id`) : id;
      const want = path === '/docs' ? `/docs#${heading}` : link;
      const el = `document.getElementById(${JSON.stringify(heading)})`;
      await b.evaluate(`${el}.scrollIntoView({block:'center'})`);
      const at = (sel) => b.evaluate(`(()=>{const r=${el}.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      const mouse = (type, p, more = {}) => b.send('Input.dispatchMouseEvent', { type, ...p, ...more });
      const shown = () => b.evaluate(`getComputedStyle(${el}.querySelector('.section-copy')).opacity`);
      const hovers = await b.evaluate(`matchMedia('(hover: hover)').matches`);
      await mouse('mouseMoved', { x: 2, y: 2 });
      if (hovers) assert.equal(await shown(), '0', `${path}: hidden until pointed at`);
      await mouse('mouseMoved', await at(`#${heading}-label`));
      assert.equal(await shown(), '1', path);
      const button = await at('.section-copy');
      await mouse('mouseMoved', button);
      assert.equal(await shown(), '1', `${path}: it stays on the way to it`);
      for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, button, { button: 'left', clickCount: 1 });
      assert.deepEqual(await b.evaluate('copied'), [b.origin + want]);
      assert.equal(await b.evaluate(`${el}.querySelector('.section-copy-status').textContent`), 'Link copied');
      await until(b, `!${el}.querySelector('.section-copy-status').textContent`);
      await b.evaluate('document.activeElement.blur()');
      await mouse('mouseMoved', { x: 2, y: 2 });
      await b.evaluate(`${el}.querySelector('.section-copy').focus()`);
      assert.equal(await shown(), '1', `${path}: focus shows it`);
      // The link lands with its heading on screen.
      await b.send('Page.navigate', { url: 'about:blank' });
      await open(b, want);
      await until(b, `(()=>{const r=${el}.getBoundingClientRect();return r.top>=0&&r.top<innerHeight;})()`);
    }
  }, serve);
});

test('changelog: headings that Show older or a filter brings in get their button, and a link to one finds its page', { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async (b) => {
    await open(b, '/changelog');
    const ready = `(()=>{const all=[...document.querySelectorAll('.cl-section h2')];return all.length>0&&all.every(h=>h.querySelectorAll('.section-copy').length===1);})()`;
    await b.evaluate(`document.querySelector('.cl-older').click()`);
    await until(b, `document.querySelectorAll('.cl-entry').length===100`);
    await until(b, ready);
    assert.deepEqual(await b.evaluate(`(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.filter((x,i)=>ids.indexOf(x)!==i);})()`), []);
    await b.evaluate(`document.querySelector('.cl-areas [data-cat="chat"]').click()`);
    await until(b, `document.querySelector('.cl-timeline').dataset.matching==='40'`);
    await until(b, ready);
    // Links copied from a filtered list and from the plain third page. Filtering regroups the list, so
    // the first names a change that is not the last under its heading on the page the link opens.
    for (const query of ['?type=feature', '?page=3']) {
      await open(b, `/changelog${query}`);
      const from = await b.evaluate(`(async()=>{const h=[...document.querySelectorAll('.cl-section h2')].at(-1);h.querySelector('.section-copy').click();await 0;return{url:copied[0],label:document.getElementById(h.id+'-label').textContent,sha:h.id.split('-')[1]};})()`);
      await open(b, '/signup');
      await b.send('Page.navigate', { url: from.url });
      await until(b, `location.search.startsWith('?item=')&&!!document.querySelector('.section-copy')`);
      const lands = `(()=>{let li=document.querySelector('.cl-entry[id^="${from.sha}"]');while(li&&!li.matches('.cl-section'))li=li.previousElementSibling;const r=li?.getBoundingClientRect();return !!r&&r.top>=0&&r.top<60&&li.textContent.startsWith(${JSON.stringify(from.label)});})()`;
      await until(b, lands);
      // Followed from the changelog itself, only the hash changes: no page load.
      await open(b, '/changelog');
      await b.evaluate(`location.href=${JSON.stringify(from.url)}`).catch(leaving);
      await until(b, `location.search.startsWith('?item=')&&!!document.querySelector('.section-copy')`);
      await until(b, lands);
    }
    // To a heading already on the page, it goes there without a load.
    await open(b, '/changelog');
    const here = await b.evaluate(`[...document.querySelectorAll('.cl-section h2')].at(-1).id`);
    await b.evaluate(`location.hash=${JSON.stringify(here)}`);
    await until(b, `location.search===''&&(r=>r.top>=0&&r.top<60)(document.getElementById(${JSON.stringify(here)}).getBoundingClientRect())`);
    assert.deepEqual(b.errors, []);
  }, serve);
});
