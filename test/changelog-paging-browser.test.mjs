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
 shippedAt:new Date(Date.now()-i*3_600_000).toISOString(),changeType:['feature','enhancement','bug_fix'][i%3],categories:[areas[i%4]]}));
const env={DB:d1(['0002_releases_cache.sql','0006_changelog_entries.sql','0024_changelog_credits.sql']),CHANGELOG_TOKEN:'t'.repeat(40)};
for(const part of [entries.slice(0,100),entries.slice(100)]){
 const res=await worker.fetch(new Request('https://yoke.is/api/changelog/entries',{method:'POST',headers:{authorization:`Bearer ${env.CHANGELOG_TOKEN}`},body:JSON.stringify({entries:part})}),env);
 assert.equal((await res.json()).inserted,part.length);
}
const credit=async(list,contributors)=>assert.equal((await worker.fetch(new Request('https://yoke.is/api/changelog/credits',{method:'POST',headers:{authorization:`Bearer ${env.CHANGELOG_TOKEN}`},
 body:JSON.stringify({rule:'r1',credits:list.map(e=>({sha:e.sha,contributors}))})}),env)).status,200);
// Ada shipped the first ten changes, Bo the next twenty, and nobody is known for the rest.
const ada=[{id:'gh-11',login:'ada'}],bo=[{id:'gh-12',login:'bo'}],bos=entries.slice(10,30);
await credit(entries.slice(0,10),ada);
await credit(bos,bo);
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

test('changelog paging: hovering a title shows its link, which goes to that change and keeps the filter on screen',{skip:!chromePath,timeout:60000},async()=>{
 await withBrowser(async(b)=>{
  const {evaluate,send,errors}=b;
  await open(b,'/changelog?area=board');
  await send('Emulation.setDeviceMetricsOverride',{width:1100,height:700,deviceScaleFactor:1,mobile:false});
  const slug=entries[8].slug,entry=`document.getElementById(${JSON.stringify(slug)})`,href=`/changelog?item=${slug}`;
  const at=(sel)=>evaluate(`(()=>{const r=${entry}.querySelector('${sel}').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  const mouse=(type,p,more={})=>send('Input.dispatchMouseEvent',{type,...p,...more});
  const shown=()=>evaluate(`[...document.querySelectorAll('a.section-copy')].filter(a=>getComputedStyle(a).opacity==='1').map(a=>a.closest('.cl-entry').id)`);
  await evaluate(`window.copied=[];navigator.clipboard.writeText=async t=>{copied.push(t)};${entry}.scrollIntoView({block:'start',behavior:'instant'})`);
  assert.deepEqual(await shown(),[],'no link shows until a title is pointed at');
  await mouse('mouseMoved',await at('summary'));
  assert.deepEqual(await shown(),[slug]);
  const link=await at('a.section-copy');
  await mouse('mouseMoved',link);
  assert.deepEqual(await shown(),[slug],'it stays on the way to it');
  assert.equal(await evaluate(`${entry}.querySelector('a.section-copy').getAttribute('href')`),href);
  await evaluate(`${entry}.querySelector('details').open=false`);
  // A click to open it in a new tab is left to the browser: this page stays as it was.
  const left=await evaluate(`(()=>{let left;addEventListener('click',ev=>{left=!ev.defaultPrevented;ev.preventDefault();},{once:true});
   ${entry}.querySelector('a.section-copy').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,metaKey:true}));return{left,url:location.search,lit:!!document.querySelector('.cl-entry.lit'),copied};})()`);
  assert.deepEqual(left,{left:true,url:'?area=board',lit:false,copied:[]});
  for(const type of ['mousePressed','mouseReleased'])await mouse(type,link,{button:'left',clickCount:1});
  assert.deepEqual(await evaluate(`({url:location.pathname+location.search,lit:${entry}.classList.contains('lit'),open:${entry}.querySelector('details').open,n:document.querySelectorAll('.cl-entry').length})`),
   {url:href,lit:true,open:true,n:30});
  await until(b,`(()=>{const r=${entry}.getBoundingClientRect();return Math.abs((r.top+r.bottom)/2-innerHeight/2)<40;})()`);
  assert.deepEqual(asked,['?area=board'],'without loading the page again');
  assert.deepEqual(await evaluate(`({copied,said:${entry}.querySelector('.section-copy-status').textContent})`),{copied:[b.origin+href],said:'Link copied'});
  // The note is just below the title, and a click on it (to select an address that couldn't be copied) folds nothing.
  assert.deepEqual(await evaluate(`(()=>{const e=${entry},n=e.querySelector('.section-copy-status'),gap=n.getBoundingClientRect().top-e.querySelector('summary').getBoundingClientRect().bottom;n.click();
   return{below:gap>=0&&gap<12,open:e.querySelector('details').open};})()`),{below:true,open:true});
  // The title and its link are two controls to a screen reader, not one.
  const {nodes}=await send('Accessibility.getFullAXTree');
  const named=(role,name)=>nodes.filter(n=>!n.ignored&&n.role?.value===role&&n.name?.value===name).length;
  assert.deepEqual([named('DisclosureTriangle','Change 8'),named('link','Copy link to Change 8')],[1,1]);
  // Pressed again while it still flashes, it flashes its whole time again.
  await b.sleep(1800);
  await evaluate(`${entry}.querySelector('a.section-copy').click()`);
  await b.sleep(1300);
  const lit=`[...document.querySelectorAll('.cl-entry.lit')].map(e=>e.id)`;
  assert.deepEqual(await evaluate(lit),[slug]);
  // Another one pressed meanwhile takes the flash, and nothing stays lit.
  await evaluate(`document.getElementById(${JSON.stringify(entries[0].slug)}).querySelector('a.section-copy').click()`);
  assert.deepEqual(await evaluate(lit),[entries[0].slug]);
  await until(b,`!document.querySelector('.cl-entry.lit')`);
  await open(b,href);
  assert.equal(await evaluate(`document.querySelector('.cl-entry.lit')?.id`),slug,'opened from its link');
  // The keyboard reaches it right after its title.
  await evaluate(`document.querySelector('.cl-entry.lit summary').focus()`);
  await b.tab(1);
  assert.deepEqual(await evaluate(`({name:document.activeElement.getAttribute('aria-label'),opacity:getComputedStyle(document.activeElement).opacity})`),{name:'Copy link to Change 8',opacity:'1'});
  // Enter on it goes to the change, and doesn't fold its words.
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',text:type==='keyDown'?'\r':undefined,windowsVirtualKeyCode:13});
  assert.deepEqual(await evaluate(`({open:document.activeElement.closest('details').open,lit:!!document.querySelector('.cl-entry.lit')})`),{open:true,lit:true});
  assert.deepEqual(errors,[]);
 },serve);
});

test('changelog paging: where nothing hovers, every title shows its link',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async(b)=>{
  await b.send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await open(b);
  assert.deepEqual(await b.evaluate(`({touch:matchMedia('(hover: none)').matches,shown:[...document.querySelectorAll('a.section-copy')].filter(a=>getComputedStyle(a).opacity==='1').length,over:document.documentElement.scrollWidth-innerWidth,
   box:(r=>[r.width,r.height>=44,r.left>=0])(document.querySelector('a.section-copy').getBoundingClientRect())})`),
   {touch:true,shown:50,over:0,box:[44,true,true]});
 },serve);
});

const seen=`({n:document.querySelectorAll('.cl-entry').length,total:document.querySelector('.cl-stat[data-only-type=""] .cl-stat-n').textContent,
 features:document.querySelector('.cl-stat[data-only-type="feature"] .cl-stat-n').textContent,period:document.querySelector('[data-stat-period]').textContent,
 chosen:document.querySelector('.cl-contributor select').selectedOptions[0].textContent,pills:[...document.querySelectorAll('.cl-pill')].map(p=>p.firstChild.textContent),
 count:document.querySelector('.cl-count').textContent,url:location.pathname+location.search})`;
const pick=(id)=>`{const s=document.querySelector('.cl-contributor select');s.value=${JSON.stringify(id)};s.dispatchEvent(new Event('change',{bubbles:true}));}`;

test('changelog paging: picking a contributor filters the entries and the totals, and the address reopens the same view',{skip:!chromePath,timeout:60000},async()=>{
 await withBrowser(async(b)=>{
  const {evaluate,errors}=b;
  await open(b);
  // Held on Past year, so the totals don't move on their own and every change made this year counts.
  await evaluate(`document.querySelector('[data-stat-pause]').click();for(let i=0;i<3;i++)document.querySelector('[data-stat-period]').click()`);
  const all=await evaluate(seen);
  assert.deepEqual([all.n,all.total,all.period,all.chosen,all.pills,all.url],[50,'120','Past year','All',[],'/changelog']);
  await evaluate(pick('gh-11'));
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='10'`);
  // Of changes 0 to 9, 0, 3, 6 and 9 are features.
  const adas={n:10,total:'10',features:'4',period:'Past year',chosen:'ada',pills:['ada'],count:'10 of 120',url:'/changelog?contributor=gh-11'};
  assert.deepEqual(await evaluate(seen),adas);
  await evaluate(`document.querySelector('.cl-type-filter[data-type="feature"]').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='4'`);
  assert.equal(await evaluate(`location.search`),'?type=feature&contributor=gh-11');
  await open(b,'/changelog?contributor=gh-11');
  await evaluate(`document.querySelector('[data-stat-pause]').click();for(let i=0;i<3;i++)document.querySelector('[data-stat-period]').click()`);
  assert.deepEqual(await evaluate(seen),adas,'opened from its address');
  await evaluate(`document.querySelector('.cl-pill-x').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='120'`);
  assert.deepEqual(await evaluate(seen),all,'removing the filter puts everything back');
  await evaluate(pick('gh-11'));
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='10'`);
  await evaluate(`document.querySelector('.cl-clear').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='120'`);
  assert.deepEqual(await evaluate(seen),all,'so does clear all');
  assert.deepEqual(errors,[]);
 },serve);
});

test('changelog paging: on a phone the contributor menu is 44px tall and the page doesn\'t scroll sideways, even with the longest name',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async(b)=>{
  await open(b);
  const size=await b.evaluate(`(()=>{const s=document.querySelector('.cl-contributor select');s.options[1].textContent='W'.repeat(39);s.selectedIndex=1;
   return{height:s.getBoundingClientRect().height,over:document.documentElement.scrollWidth-innerWidth};})()`);
  assert.ok(size.height>=44,`menu ${size.height}px`);
  assert.ok(size.over<=0,`${size.over}px too wide`);
 },serve);
});

const bosView={n:20,total:'20',chosen:'bo',pills:['bo'],count:'20 of 120',url:'/changelog?contributor=gh-12'};
const everyone={n:50,total:'120',chosen:'All',pills:[],count:'120 of 120',url:'/changelog'};
const shownNow=async(b)=>{const {features,period,...rest}=await b.evaluate(seen);return rest;};

test('changelog paging: until a new contributor\'s changes arrive, the page still names the one whose changes and totals it shows',{skip:!chromePath,timeout:60000},async()=>{
 await withBrowser(async(b)=>{
  await open(b,'/changelog?contributor=gh-12');
  assert.deepEqual(await shownNow(b),bosView);
  let release;
  slow={'?contributor=gh-11':new Promise(r=>release=r)};
  await b.evaluate(pick('gh-11'));
  await until(b,`document.querySelector('.cl-timeline').getAttribute('aria-busy')==='true'`);
  assert.deepEqual(await shownNow(b),bosView,'Bo\'s changes are still Bo\'s');
  // Another filter chosen meanwhile keeps the pick that was asked for.
  await b.evaluate(`document.querySelector('.cl-type-filter[data-type="feature"]').click()`);
  await until(b,`document.querySelector('.cl-timeline').dataset.matching==='4'`);
  assert.equal(await b.evaluate(`location.search`),'?type=feature&contributor=gh-11');
  assert.equal(await b.evaluate(`document.querySelector('.cl-contributor select').selectedOptions[0].textContent`),'ada');
  release();
  await b.sleep(200);
  assert.equal(await b.evaluate(`document.querySelector('.cl-timeline').dataset.matching`),'4','the late answer is dropped');
  assert.deepEqual(b.errors,[]);
 },serve);
});

test('changelog paging: a contributor whose last credit has gone is never named beside everyone\'s changes',{skip:!chromePath,timeout:60000},async()=>{
 try{
  await withBrowser(async(b)=>{
   await open(b);
   await credit(bos,[]);
   await b.evaluate(pick('gh-12'));
   await until(b,`document.querySelector('.cl-timeline').getAttribute('aria-busy')===null`);
   assert.deepEqual(asked,['','?contributor=gh-12']);
   assert.deepEqual(await shownNow(b),everyone);
   assert.deepEqual(await b.evaluate(`[...document.querySelector('.cl-contributor select').options].map(o=>o.textContent)`),['All','ada'],'nor offered again');
   assert.deepEqual(b.errors,[]);
  },serve);
  // The same, found out by Show older: with 60 changes, Bo has a second page. A new browser has no page cached.
  await withBrowser(async(b)=>{
   await credit(entries.slice(10,70),bo);
   await open(b,'/changelog?contributor=gh-12');
   await credit(entries.slice(10,70),[]);
   await b.evaluate(`document.querySelector('.cl-older').click()`);
   await until(b,`document.querySelector('.cl-timeline').dataset.matching==='120'`);
   assert.deepEqual(asked,['?contributor=gh-12','?contributor=gh-12&page=2','']);
   assert.deepEqual(await shownNow(b),everyone);
   assert.deepEqual(b.errors,[]);
  },serve);
 }finally{await credit(entries.slice(10,70),[]);await credit(bos,bo);}
});
