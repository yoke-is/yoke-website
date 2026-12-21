import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withBrowser,chromePath} from './browser.mjs';
import {d1} from './d1.mjs';
import worker from '../src/worker.js';
import {validEntry} from '../src/changelog.js';

if(process.env.CI&&!chromePath)throw new Error('CI requires Chrome for the changelog paging checks');

// 120 changes an hour apart: every fourth on the Board, the rest elsewhere.
const areas=['board','chat','voice','agents'];
const entries=Array.from({length:120},(_,i)=>validEntry({sha:i.toString(16).padStart(40,'0'),title:`Change ${i}`,summary:'What changed.',
 shippedAt:new Date(Date.parse('2026-12-17T00:00:00Z')-i*3_600_000).toISOString(),changeType:['feature','enhancement','bug_fix'][i%3],categories:[areas[i%4]]}));
const env={DB:d1(),CHANGELOG_TOKEN:'t'.repeat(40)};
for(const part of [entries.slice(0,100),entries.slice(100)]){
 const res=await worker.fetch(new Request('https://yoke.is/api/changelog/entries',{method:'POST',headers:{authorization:`Bearer ${env.CHANGELOG_TOKEN}`},body:JSON.stringify({entries:part})}),env);
 assert.equal((await res.json()).inserted,part.length);
}
// A stored copy of the releases that never goes stale, so the page doesn't ask GitHub for them.
env.DB.db.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, '[]', '9999-01-01T00:00:00Z')").run();

// The queries /changelog was asked for, and answers to hold back, by query. Only /changelog goes to the
// Worker: its /ph/ would send the page's analytics on to PostHog.
let asked,slow;
const serve=async(request)=>{
 const {pathname,search}=new URL(request.url);
 if(pathname!=='/changelog')return new Response(null,{status:404});
 asked.push(search);
 await slow[search];
 return worker.fetch(request,env);
};

// Opens a page and waits until it has landed on `lands` and changelog.js has run to its end, where it shows the period controls.
async function open(b,path='/changelog',lands=path){
 asked=[];slow={};
 await b.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await b.send('Page.navigate',{url:b.origin+path});
 // Read from the navigation events: a command sent while the page swaps fails with 'Not attached to an active page'.
 for(let n=0;n<200&&!b.navigations.includes(b.origin+lands);n++)await b.sleep(30);
 assert.ok(b.navigations.includes(b.origin+lands),`never reached ${lands}; went to ${b.navigations.join(', ')}`);
 await until(b,`document.querySelector('.cl-period-controls')?.hidden===false`);
}
const until=async({evaluate,sleep},expr)=>{for(let n=0;n<200;n++){if(await evaluate(expr))return;await sleep(30);}throw new Error(`never: ${expr}`);};

test('changelog paging: a filter fetches its matches from the server, and Show older adds the next page below',{skip:!chromePath,timeout:60000},async()=>{
 await withBrowser(async(b)=>{
  const {evaluate,errors}=b;
  await open(b);
  assert.equal(await evaluate(`document.querySelectorAll('.cl-entry').length`),50);
  assert.equal(await evaluate(`document.querySelector('.cl-count').textContent`),'120 of 120');
  await evaluate(`document.querySelector('.cl-areas [data-cat="board"]').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='30'`);
  const board=await evaluate(`({cats:[...new Set([...document.querySelectorAll('.cl-entry')].map(li=>li.dataset.cats))],n:document.querySelectorAll('.cl-entry').length,
   url:location.pathname+location.search,count:document.querySelector('.cl-count').textContent,pressed:document.querySelector('.cl-areas [data-cat="board"]').getAttribute('aria-pressed'),
   older:!!document.querySelector('.cl-older'),active:!document.querySelector('.cl-active').hidden})`);
  assert.deepEqual(asked,['','?area=board']);
  assert.deepEqual(board,{cats:['board'],n:30,url:'/changelog?area=board',count:'30 of 120',pressed:'true',older:false,active:true},'the oldest Board change, from 116 hours back, is on the first page');
  await evaluate(`document.querySelector('.cl-clear').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='120'`);
  assert.equal(await evaluate(`location.pathname+location.search`),'/changelog');
  await evaluate(`document.querySelector('.cl-older').click()`);
  await until(b,`document.querySelectorAll('.cl-entry').length===100`);
  assert.deepEqual(await evaluate(`({newer:!!document.querySelector('.cl-newer'),older:document.querySelector('.cl-older')?.getAttribute('href'),focus:document.activeElement===document.querySelectorAll('.cl-entry')[50].querySelector('summary'),url:location.pathname+location.search})`),
   {newer:false,older:'/changelog?page=3',focus:true,url:'/changelog'},'focus moves to the first added change; the URL stays the page');
  await evaluate(`document.querySelector('.cl-older').click()`);
  await until(b,`document.querySelectorAll('.cl-entry').length===120`);
  assert.equal(await evaluate(`document.querySelector('.cl-pages').hidden`),true,'nothing older: no link');
  assert.deepEqual(errors,[]);
 },serve);
});

test('changelog paging: on a phone the filter chips are 44px tall and the stat labels 13px',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async(b)=>{
  await open(b);
  const sizes=await b.evaluate(`({chips:Math.min(...[...document.querySelectorAll('.cl-filters button')].map(x=>x.getBoundingClientRect().height)),
   label:parseFloat(getComputedStyle(document.querySelector('.cl-stat-label')).fontSize),more:document.querySelector('.cl-older').getBoundingClientRect().height})`);
  assert.ok(sizes.chips>=44,`chips ${sizes.chips}px`);
  assert.ok(sizes.label>=13,`labels ${sizes.label}px`);
  assert.ok(sizes.more>=44,`Show older ${sizes.more}px`);
 },serve);
});

test('changelog paging: a #slug of a change on another page reloads as ?item=, which the server serves on its page',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async(b)=>{
  const item=`?item=${entries[80].slug}`;
  await open(b,`/changelog#${entries[80].slug}`,`/changelog${item}`);
  assert.deepEqual(asked,['',item]);
  assert.deepEqual(await b.evaluate(`({page:document.querySelector('.cl-timeline').dataset.page,there:!!document.getElementById(${JSON.stringify(entries[80].slug)})})`),{page:'2',there:true});
 },serve);
});

test('changelog paging: a filter chosen while older changes load drops them, and Show older works again after',{skip:!chromePath,timeout:60000},async()=>{
 await withBrowser(async(b)=>{
  const {evaluate,errors}=b;
  await open(b);
  let release;
  slow={'?page=2':new Promise(r=>release=r)};
  await evaluate(`document.querySelector('.cl-older').click()`);
  await evaluate(`document.querySelector('.cl-areas [data-cat="board"]').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='30'`);
  assert.ok(asked.includes('?page=2'),'the older changes were asked for');
  release();
  await b.sleep(300);
  assert.deepEqual(await evaluate(`({n:document.querySelectorAll('.cl-entry').length,cats:[...new Set([...document.querySelectorAll('.cl-entry')].map(li=>li.dataset.cats))],url:location.pathname+location.search})`),
   {n:30,cats:['board'],url:'/changelog?area=board'},'the late page of unfiltered changes is dropped');
  await evaluate(`document.querySelector('.cl-clear').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='120'`);
  await evaluate(`document.querySelector('.cl-older').click()`);
  await until(b,`document.querySelectorAll('.cl-entry').length===100`);
  assert.deepEqual(errors,[]);
 },serve);
});

test('changelog paging: an ?item= page shows no filter the server didn\'t apply, and keeps its link to newer changes',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async(b)=>{
  await open(b,`/changelog?item=${entries[119].slug}&type=feature`);
  assert.deepEqual(await b.evaluate(`({active:document.querySelector('.cl-active').hidden,pressed:document.querySelector('.cl-type-filter[data-type="feature"]').getAttribute('aria-pressed'),
   page:document.querySelector('.cl-timeline').dataset.page,newer:document.querySelector('.cl-newer')?.getAttribute('href'),lit:!!document.querySelector('.cl-entry.lit')})`),
   {active:true,pressed:'false',page:'3',newer:'/changelog?page=2',lit:true});
 },serve);
});
