import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {withBrowser,chromePath} from './browser.mjs';

if(process.env.CI&&!chromePath) throw new Error('CI requires Chrome for composer fidelity checks');
const labels=['Attach a file','Take a screenshot','Draw on a canvas','Terminal','Emoji'];
test('both hero composers match the app placeholder and toolbar at desktop and phone widths', {skip:!chromePath,timeout:30000}, async()=>{
 await withBrowser(async({origin,send,evaluate,sleep,errors})=>{
  for(const width of [1440,390]) for(const path of ['/','/features.html']){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   await send('Page.navigate',{url:(process.env.YOKE_HERO_ORIGIN||origin)+path});
   for(let n=0;n<100;n++) {if(await evaluate(`(()=>{const r=document.querySelector('#app-demo')?.shadowRoot;return !!r?.querySelector('.chapters button')&&[...r.querySelectorAll('link')].every(l=>l.sheet)})()`))break;await sleep(30);}
   await evaluate(`document.querySelector('#app-demo').scrollIntoView({block:'center'});document.querySelector('#app-demo').shadowRoot.querySelectorAll('.chapters button')[4].click()`);
   await sleep(150);
   const state=await evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot,c=r.querySelector('[data-composer]'),row=r.querySelector('.vc-row'),box=row.getBoundingClientRect();return {tag:c.tagName,placeholder:c.placeholder,value:c.value,readonly:c.readOnly,rows:c.rows,sendDisabled:r.querySelector('[data-send]').disabled,modes:[...r.querySelectorAll('.vc-modes button')].map(b=>b.dataset.mode),tools:[...r.querySelectorAll('.vc-tools button')].map(b=>{const s=b.querySelector('svg'),a=b.getBoundingClientRect();return {label:b.getAttribute('aria-label'),title:b.title,svg:!!s,iconWidth:s?getComputedStyle(s).width:null,stroke:s?.getAttribute('stroke-width'),fits:a.left>=box.left-1&&a.right<=box.right+1&&a.width>0}})}})()`);
   if(process.env.YOKE_SCREENSHOTS){await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});const{data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(`${process.env.YOKE_SCREENSHOTS}/composer-${path==='/'?'home':'features'}-${width}.png`,Buffer.from(data,'base64'));}
   assert.equal(state.tag,'TEXTAREA');assert.equal(state.placeholder,'Message Concierge — @ to ask another');assert.equal(state.value,'');assert.equal(state.readonly,true);assert.equal(state.rows,2);assert.equal(state.sendDisabled,true);
   assert.deepEqual(state.modes,['send','ptt','speak']);assert.deepEqual(state.tools.map(t=>t.label),labels);
   for(const tool of state.tools){assert.equal(tool.title,tool.label);assert.equal(tool.svg,true);assert.equal(tool.iconWidth,'16px');assert.equal(tool.stroke,'1.75');assert.equal(tool.fits,true);}
  }
  assert.deepEqual(errors,[]);
 });
});


test('the hero transcribes speech into the textarea and updates Send as the story advances', {skip:!chromePath,timeout:25000}, async()=>{
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.navigate',{url:origin});
  for(let n=0;n<100;n++){if(await evaluate(`!!document.querySelector('#app-demo')?.shadowRoot?.querySelector('[data-composer]')`))break;await sleep(30);}
  await evaluate(`document.querySelector('#app-demo').scrollIntoView({block:'center'})`);
  let typed;
  for(let n=0;n<240;n++){typed=await evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot;return {value:r.querySelector('[data-composer]').value,disabled:r.querySelector('[data-send]').disabled}})()`);if(typed.value?.length>=7)break;await sleep(50);}
  assert.match(typed.value,/^Fresher/);assert.equal(typed.disabled,false);
  const row=await evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot,mid=s=>{const b=r.querySelector(s).getBoundingClientRect();return b.height?Math.round((b.top+b.bottom)/2):null};return ['.vc-modes','[data-autosend]','.vc-tools','.vc-send'].map(mid)})()`);
  assert.ok(row.every(y=>y!==null&&Math.abs(y-row[0])<=2),`the modes, Auto-send, tools and Send share one row: ${row}`);
  await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelectorAll('.chapters button')[2].click()`);
  const sent=await evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot;return {value:r.querySelector('[data-composer]').value,disabled:r.querySelector('[data-send]').disabled,thread:r.querySelector('[data-thread]').textContent}})()`);
  assert.equal(sent.value,'');assert.equal(sent.disabled,true);assert.match(sent.thread,/Fresher news results/);
 });
});
