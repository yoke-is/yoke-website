import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withBrowser,chromePath} from './browser.mjs';
import {renderPage,validEntry} from '../src/changelog.js';
import {picturedItems} from '../src/release-visuals.js';

if(process.env.CI&&!chromePath)throw new Error('CI requires Chrome for the changelog modal checks');

const entries=[validEntry({sha:'a'.repeat(40),title:'Keep reading replies aloud as they arrive',summary:'Replies are read aloud as they arrive.',bullets:['One more detail'],shippedAt:'2026-12-14T12:00:00Z',changeType:'feature',categories:['voice','chat']})];

test('changelog: clicking a picture opens it larger in a dialog, and leaves the entry and the page alone',{skip:!chromePath,timeout:30000},async()=>{
 const html=`<main class="wrap changelog">${renderPage(entries,[])}</main>`;
 await withBrowser(async({origin,send,evaluate,sleep,errors})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:origin+'/'});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)};new Promise(r=>{const s=document.createElement('script');s.src='/changelog.js';s.onload=r;document.head.append(s)})`);
  for(let n=0;n<200;n++){if(await evaluate(`!!document.querySelector('.cl-shot img')`))break;await sleep(30);}
  const at=await evaluate(`(()=>{const d=document.querySelector('.cl-shot');d.scrollIntoView({block:'center'});const b=d.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,label:d.getAttribute('aria-label')}})()`);
  assert.equal(at.label,'Show larger: The Read aloud switch, on, in the top bar');
  const click=async(x,y)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
  await click(at.x,at.y);
  for(let n=0;n<100;n++){if(await evaluate(`!!document.querySelector('dialog.cl-modal[open]')`))break;await sleep(30);}
  const shown=await evaluate(`(()=>{const d=document.querySelector('dialog.cl-modal');return {open:!!d?.open,foot:d?.querySelector('.cl-modal-foot').innerHTML,image:d?.querySelector('.cl-modal-body img')?.getAttribute('src').replace(location.origin,''),entryOpen:document.querySelector('.cl-entry details').open,url:location.pathname}})()`);
  assert.deepEqual(shown,{open:true,foot:'The Read aloud switch, on, in the top bar',image:'/changelog-pictures/read-aloud.webp',entryOpen:true,url:'/'});
  // The opening animation scales the dialog up from .94; measure it at full size.
  await evaluate(`Promise.all(document.querySelector('dialog.cl-modal').getAnimations().map(a=>a.finished))`);
  const wide=await evaluate(`[document.querySelector('.cl-shot'),document.querySelector('.cl-modal-body img')].map(n=>n.getBoundingClientRect().width)`);
  assert.ok(wide[1]>wide[0]*1.4,`larger in the dialog: ${wide}`);
  const box=await evaluate(`(()=>{const r=document.querySelector('dialog.cl-modal').getBoundingClientRect();return {x:r.left+8,y:r.top+20,outX:r.left-10>0?r.left-10:5,outY:r.top-10>0?r.top-10:5}})()`);
  await click(box.x,box.y);await sleep(100);
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),true,'a click on the dialog\'s padding keeps it open');
  await click(box.outX,box.outY);
  for(let n=0;n<100;n++){if(!await evaluate(`document.querySelector('dialog.cl-modal').open`))break;await sleep(30);}
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),false,'a click on the backdrop closes it');
  const again=await evaluate(`(()=>{const b=document.querySelector('.cl-shot').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
  await click(again.x,again.y);
  for(let n=0;n<100;n++){if(await evaluate(`document.querySelector('dialog.cl-modal').open`))break;await sleep(30);}
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),true,'it opens again');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  for(let n=0;n<100;n++){if(!await evaluate(`document.querySelector('dialog.cl-modal').open`))break;await sleep(30);}
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),false,'Esc closes it');
  assert.equal(await evaluate(`document.activeElement.classList.contains('cl-shot')`),true,'focus returns to the picture');
  assert.deepEqual(errors,[]);
 });
});

test('changelog: a click leaves no focus ring on an entry; the keyboard gets a quiet amber one, never the black one',{skip:!chromePath,timeout:30000},async()=>{
 const html=`<main class="wrap changelog">${renderPage(entries,[])}</main>`;
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  await send('Page.navigate',{url:origin+'/'});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)};new Promise(r=>{const s=document.createElement('script');s.src='/changelog.js';s.onload=r;document.head.append(s)})`);
  const at=await evaluate(`(()=>{const s=document.querySelector('.cl-entry summary');s.scrollIntoView({block:'center'});const b=s.getBoundingClientRect();return {x:b.x+40,y:b.y+b.height/2}})()`);
  const ring=`(()=>{const s=document.querySelector('.cl-entry summary');const c=getComputedStyle(s);return {focused:document.activeElement===s||null,style:c.outlineStyle,width:c.outlineWidth,color:c.outlineColor}})()`;
  // Some browsers match :focus-visible on a clicked <summary>. Chrome does after a key press, so press one,
  // then a pointerdown (marked by the page script, without changing Chrome's own mode), then focus: no ring.
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16});
  const after=await evaluate(`(()=>{const s=document.querySelector('.cl-entry summary');s.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));s.focus();return s.matches(':focus-visible')})()`);
  assert.equal(after,true,'the browser would ring it');
  assert.equal((await evaluate(ring)).style,'none','no ring after a pointer');
  for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:'left',clickCount:1});
  assert.equal((await evaluate(ring)).style,'none','no ring after a real click');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16});
  await evaluate(`document.querySelector('.cl-entry summary').blur()`);
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  await evaluate(`(()=>{const s=document.querySelector('.cl-entry summary');s.focus();})()`);
  const kb=await evaluate(ring);
  assert.deepEqual(kb,{focused:true,style:'solid',width:'2px',color:'rgb(255, 178, 0)'},'keyboard focus is the quiet amber ring');
 });
});

test('changelog: a picture is as wide as its entry, 16:9, at desktop and phone widths, and one for a whole area links to Features',{skip:!chromePath,timeout:30000},async()=>{
 const some=[...entries,validEntry({sha:'b'.repeat(40),title:'Boards open almost instantly',summary:'Faster.',shippedAt:'2026-12-14T11:00:00Z',changeType:'enhancement',categories:['board','performance','security']})];
 const html=`<main class="wrap changelog">${renderPage(some,[])}</main>`;
 await withBrowser(async({origin,send,evaluate,sleep,errors})=>{
  await send('Page.navigate',{url:origin+'/'});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)};new Promise(r=>{const s=document.createElement('script');s.src='/changelog.js';s.onload=r;document.head.append(s)})`);
  await evaluate(`Promise.all([...document.querySelectorAll('.cl-shot img')].map(n=>{n.loading='eager';return n.decode()}))`);
  for(const width of [1440,390]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   const at=await evaluate(`({page:document.documentElement.scrollWidth,shots:[...document.querySelectorAll('.cl-shot')].map(n=>{const b=n.getBoundingClientRect(),e=n.closest('.cl-entry').getBoundingClientRect(),i=n.querySelector('img').getBoundingClientRect();return {short:e.width-b.width,ratio:b.width/b.height,gap:n.closest('.cl-entry').querySelector('summary').getBoundingClientRect().top-b.bottom,imgShort:b.width-i.width}})})`);
   assert.ok(at.page<=width,`no sideways scroll at ${width}px`);
   assert.equal(at.shots.length,2);
   for(const s of at.shots){assert.ok(Math.abs(s.short)<1);assert.ok(Math.abs(s.ratio-16/9)<0.02);assert.ok(s.gap>=0&&s.gap<30);assert.ok(s.imgShort<5);}
  }
  const open=async(width,height)=>{
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
   await evaluate(`document.querySelector('.cl-shot').click();Promise.all(document.querySelector('dialog.cl-modal').getAnimations().map(a=>a.finished))`);
   const at=await evaluate(`(()=>{const b=document.querySelector('.cl-modal-body'),i=b.querySelector('img').getBoundingClientRect(),f=document.querySelector('.cl-modal-foot').getBoundingClientRect();return {tall:b.scrollHeight-b.clientHeight,pan:b.scrollWidth-b.clientWidth,ratio:i.width/document.querySelector('.cl-shot').getBoundingClientRect().width,footIn:f.bottom<=innerHeight,page:document.documentElement.scrollWidth}})()`);
   await evaluate(`document.querySelector('dialog.cl-modal').close()`);
   return at;
  };
  const laptop=await open(1440,780);
  assert.ok(laptop.tall<=0&&laptop.pan<=0&&laptop.footIn,`the whole picture fits a short laptop screen: ${JSON.stringify(laptop)}`);
  const short=await open(1280,600);
  assert.ok(short.ratio>=1&&short.tall<=0,`a short window still fits all of it: ${JSON.stringify(short)}`);
  const sideways=await open(844,390);
  assert.ok(sideways.ratio>=1&&sideways.footIn,`no smaller than on the page on a phone held sideways: ${JSON.stringify(sideways)}`);
  const phone=await open(390,800);
  assert.ok(phone.ratio>2&&phone.pan>300&&phone.footIn&&phone.page<=390,`a phone shows it larger, dragged sideways: ${JSON.stringify(phone)}`);
  await evaluate(`document.querySelector('.cl-shot[data-feature]').click()`);
  assert.equal(await evaluate(`document.querySelector('.cl-modal-foot').innerHTML`),'A project’s Board in Yoke, with its tasks in columns. <a href="/features#board">See it on the Features page →</a>');
  assert.deepEqual(errors,[]);
 });
});

test('changelog: a link to a release lands on its heading, with its pictures as wide as a change\'s, and one opens larger',{skip:!chromePath,timeout:30000},async()=>{
 const {readFileSync}=await import('node:fs');
 const data=JSON.parse(readFileSync(new URL('../public/release-visuals/v0.1.37.json',import.meta.url),'utf8'));
 const html=`<main class="wrap changelog">${renderPage(entries,[{tag:'v0.1.37',date:'2026-12-13T12:00:00Z'}],Date.now(),undefined,[],new Map([['v0.1.37',picturedItems(data)]]))}<div style="height:2000px"></div></main>`;
 for(const [width,mobile] of [[1280,false],[390,true]])await withBrowser(async({origin,send,evaluate,sleep,errors})=>{
  await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile});
  await send('Page.navigate',{url:origin+'/#v0.1.37'});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)};document.addEventListener('scrollend',()=>{window.landed=true},{once:true});new Promise(r=>{const s=document.createElement('script');s.src='/changelog.js';s.onload=r;document.head.append(s)})`);
  // The site scrolls smoothly, and a busy machine can go several readings without drawing a frame, so an
  // unchanged scrollY doesn't mean it has stopped. The browser says when it has.
  for(let n=0;n<200;n++){if(await evaluate('!!window.landed'))break;await sleep(60);}
  const at=await evaluate(`(()=>{const w=s=>document.querySelector(s).getBoundingClientRect();return {top:w('.cl-milestone p').top,tall:w('.cl-milestone').height,news:w('.cl-news .cl-shot').width,change:w('.cl-entry .cl-shot').width,page:document.documentElement.scrollWidth}})()`);
  if(!mobile)assert.ok(at.tall>800,`the release is taller than the window: ${at.tall}`);
  assert.ok(at.top>=0&&at.top<200,`its heading is in view: ${at.top}`);
  assert.equal(at.news,at.change);
  assert.ok(at.page<=width,`fits ${width}: ${at.page}`);
  await evaluate(`Promise.all([...document.querySelectorAll('.cl-news img')].map(n=>{n.loading='eager';return n.decode()}))`);
  await evaluate(`document.querySelector('.cl-news .cl-shot').click()`);
  assert.deepEqual(await evaluate(`(()=>{const d=document.querySelector('dialog.cl-modal');return [d.open,d.querySelector('.cl-modal-foot').textContent,d.querySelector('.cl-modal-body img').getAttribute('src').replace(location.origin,'')]})()`),
   [true,data.sections[0].bullets[0].demo.alt,data.sections[0].bullets[0].demo.src]);
  assert.deepEqual(errors,[]);
 });
});

test('changelog: a link to a change inside a release\'s item opens and lights it there, and its own copy link stays on the page',{skip:!chromePath,timeout:30000},async()=>{
 const {readFileSync}=await import('node:fs');
 const data=JSON.parse(readFileSync(new URL('../public/release-visuals/v0.1.37.json',import.meta.url),'utf8'));
 const repeated={...entries[0],sha:'d39b2324a2e1'+'0'.repeat(28),slug:'d39b232-several-projects',title:'Several projects',shippedAt:'2026-12-13T11:00:00Z'};
 const html=`<main class="wrap changelog">${renderPage([repeated,...entries],[{tag:'v0.1.37',date:'2026-12-13T12:00:00Z'}],Date.now(),undefined,[],new Map([['v0.1.37',picturedItems(data)]]))}<div style="height:2000px"></div></main>`;
 // The change's own link, and one to the heading it was under before the release showed it.
 for(const hash of ['d39b232-several-projects','voice-d39b232'])await withBrowser(async({origin,send,evaluate,sleep,errors})=>{
  await send('Page.navigate',{url:`${origin}/#${hash}`});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)};new Promise(r=>{const s=document.createElement('script');s.src='/changelog.js';s.onload=r;document.head.append(s)})`);
  const part=()=>evaluate(`(()=>{const p=document.querySelector('.cl-news .cl-part');return {lit:p.classList.contains('lit'),open:p.querySelector('details').open,path:location.pathname+location.search}})()`);
  assert.deepEqual(await part(),{lit:true,open:true,path:'/'});
  await evaluate(`document.querySelector('.cl-part.lit').classList.remove('lit');document.querySelector('.cl-part .section-copy').click()`);
  assert.deepEqual(await part(),{lit:true,open:true,path:'/changelog?item=d39b232-several-projects'});
  assert.deepEqual(errors,[]);
 });
});
