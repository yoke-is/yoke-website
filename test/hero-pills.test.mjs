import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {withBrowser,chromePath} from './browser.mjs';
if(process.env.CI&&!chromePath) throw new Error('CI requires Chrome for task-pill checks');

test('hero chat uses app task pills that follow board status changes', {skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  for(const width of [1440,390]) for(const path of ['/','/features.html']){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   await send('Page.navigate',{url:origin+path});
   for(let n=0;n<100;n++){if(await evaluate(`(()=>{const r=document.querySelector('#app-demo')?.shadowRoot;return !!r?.querySelector('.chapters button')&&[...r.querySelectorAll('link')].every(l=>l.sheet)})()`))break;await sleep(30);}
   await evaluate(`document.querySelector('#app-demo').scrollIntoView({block:'center'})`);
   const P1='rgb(124, 58, 237)',P2='rgb(37, 99, 235)';
   for(const [chapter,color,prios] of [[2,'rgb(128, 126, 119)',['P1','P2']],[4,'rgb(42, 143, 82)',['P1','P2']],[5,'rgb(21, 20, 15)',['P1','P1']],[2,'rgb(128, 126, 119)',['P1','P2']]]){
    const pills=await evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot;r.querySelectorAll('.chapters button')[${chapter}].click();return [...r.querySelectorAll('[data-reply] .bead-pill')].map(p=>({id:p.dataset.bead,tag:p.tagName,label:p.textContent,display:getComputedStyle(p).display,dot:getComputedStyle(p.querySelector('.dot')).backgroundColor,dotWidth:getComputedStyle(p.querySelector('.dot')).width,priority:p.querySelector('.prio').textContent,priorityColor:getComputedStyle(p.querySelector('.prio')).backgroundColor,title:p.title}))})()`);
    assert.equal(pills.length,2);
    for(const [i,pill] of pills.entries()){
     assert.equal(pill.id,['srch-42','srch-43'][i]);assert.equal(pill.tag,'BUTTON');assert.equal(pill.label,`task-${42+i}${prios[i]}`);assert.equal(pill.display,'inline-flex');assert.equal(pill.dot,color);assert.equal(pill.dotWidth,'7px');assert.equal(pill.priority,prios[i],`chapter ${chapter}: the pill shows the card's priority`);assert.equal(pill.priorityColor,prios[i]==='P1'?P1:P2);assert.match(pill.title,new RegExp(`${prios[i]} (High|Medium) · open on the board`));
     const cardPrio=await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelector('[data-card="${pill.id}"] .prio').textContent`);assert.equal(cardPrio,prios[i]);
     const card=await evaluate(`(()=>{const c=document.querySelector('#app-demo').shadowRoot.querySelector('[data-card="${pill.id}"]');return {label:c.querySelector('.chip').textContent,title:c.querySelector('.t').textContent}})()`);
     assert.equal(card.label,`task-${42+i}`);assert.ok(pill.title.startsWith(`task-${42+i} ·`));assert.equal(card.title,['Rank fresher pages first','Tests for the fresh_first flag'][i]);
    }
   }
   await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelectorAll('.chapters button')[4].click()`);await sleep(150);
   if(process.env.YOKE_SCREENSHOTS){await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});const{data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(`${process.env.YOKE_SCREENSHOTS}/pills-${path==='/'?'home':'features'}-${width}.png`,Buffer.from(data,'base64'));}
  }
 });
});
