import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withBrowser,chromePath} from './browser.mjs';

test('teammate name tags retain names and small rounded corners at larger text sizes',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await send('Page.navigate',{url:origin+'/index.html'});
  for(let n=0;n<100;n++){
   if(await evaluate('document.readyState === "complete" && Boolean(document.querySelector(".shared-canvas .canvas-cursor span"))'))break;
   await sleep(50);
  }
  const tags=await evaluate(`(()=>{document.querySelector('.shared-canvas').style.fontSize='24px';return [...document.querySelectorAll('.shared-canvas .canvas-cursor span')].map(el=>({name:el.textContent,radius:parseFloat(getComputedStyle(el).borderTopLeftRadius),height:el.getBoundingClientRect().height}))})()`);
  assert.deepEqual(tags.map(t=>t.name),['Priya Raman','Lena Ortiz']);
  for(const tag of tags){assert.ok(tag.radius>=4&&tag.radius<=6,JSON.stringify(tag));assert.ok(tag.radius<tag.height/2,'not a pill')}
 });
});
