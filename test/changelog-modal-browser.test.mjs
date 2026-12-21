import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withBrowser,chromePath} from './browser.mjs';
import {renderPage,validEntry} from '../src/changelog.js';

if(process.env.CI&&!chromePath)throw new Error('CI requires Chrome for the changelog modal checks');

const entries=[validEntry({sha:'a'.repeat(40),title:'Keep reading replies aloud as they arrive',summary:'Replies are read aloud as they arrive.',bullets:['One more detail'],shippedAt:'2026-12-14T12:00:00Z',changeType:'feature',categories:['voice','chat']})];

test('changelog: clicking a thumbnail opens the demo larger in a dialog, and leaves the entry and the page alone',{skip:!chromePath,timeout:30000},async()=>{
 const html=`<main class="wrap changelog">${renderPage(entries,[])}</main>`;
 await withBrowser(async({origin,send,evaluate,sleep,errors})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:origin+'/'});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)};new Promise(r=>{const s=document.createElement('script');s.src='/changelog.js';s.onload=r;document.head.append(s)})`);
  for(let n=0;n<200;n++){if(await evaluate(`!!document.querySelector('.cl-demo:not([hidden]) .cl-demo-stage')`))break;await sleep(30);}
  const at=await evaluate(`(()=>{const d=document.querySelector('.cl-demo');d.scrollIntoView({block:'center'});const b=d.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,label:d.getAttribute('aria-label')}})()`);
  assert.equal(at.label,'Show “Hear replies read aloud” larger');
  const click=async(x,y)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
  await click(at.x,at.y);
  for(let n=0;n<100;n++){if(await evaluate(`!!document.querySelector('dialog.cl-modal[open]')`))break;await sleep(30);}
  const shown=await evaluate(`(()=>{const d=document.querySelector('dialog.cl-modal');const a=d?.querySelector('.cl-modal-foot a');return {open:!!d?.open,href:a?.getAttribute('href'),text:a?.textContent,stage:!!d?.querySelector('.cl-modal-stage')?.shadowRoot?.querySelector('.frame-read-aloud'),entryOpen:document.querySelector('.cl-entry details').open,url:location.pathname}})()`);
  assert.deepEqual(shown,{open:true,href:'/features#read-aloud',text:'See “Hear replies read aloud” on the Features page →',stage:true,entryOpen:true,url:'/'});
  // The opening animation scales the dialog up from .94; measure it at full size.
  await evaluate(`Promise.all(document.querySelector('dialog.cl-modal').getAnimations().map(a=>a.finished))`);
  const box=await evaluate(`(()=>{const r=document.querySelector('dialog.cl-modal').getBoundingClientRect();return {x:r.left+8,y:r.top+20,outX:r.left-10>0?r.left-10:5,outY:r.top-10>0?r.top-10:5}})()`);
  await click(box.x,box.y);await sleep(100);
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),true,'a click on the dialog\'s padding keeps it open');
  await evaluate(`document.querySelector('.cl-modal-foot a').addEventListener('click',e=>e.preventDefault(),{once:true});document.querySelector('.cl-modal-foot a').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:0,clientY:0}))`);
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),true,'a keyboard click on the link (no coordinates) keeps it open');
  await click(box.outX,box.outY);
  for(let n=0;n<100;n++){if(!await evaluate(`document.querySelector('dialog.cl-modal').open`))break;await sleep(30);}
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),false,'a click on the backdrop closes it');
  const again=await evaluate(`(()=>{const b=document.querySelector('.cl-demo').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
  await click(again.x,again.y);
  for(let n=0;n<100;n++){if(await evaluate(`document.querySelector('dialog.cl-modal').open`))break;await sleep(30);}
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),true,'it opens again');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  for(let n=0;n<100;n++){if(!await evaluate(`document.querySelector('dialog.cl-modal').open`))break;await sleep(30);}
  assert.equal(await evaluate(`document.querySelector('dialog.cl-modal').open`),false,'Esc closes it');
  assert.equal(await evaluate(`document.activeElement.classList.contains('cl-demo')`),true,'focus returns to the thumbnail');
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
