import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {withBrowser,chromePath} from './browser.mjs';
if(process.env.CI&&!chromePath)throw new Error('CI requires Chrome for Features task labels');

test('Features examples and every card drawer use task labels without visible raw IDs',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  for(const width of [1440,390]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   const waitFor=async(predicate)=>{for(let n=0;n<200;n++){if(await evaluate(predicate))return;await sleep(30);}throw new Error('Features page did not become ready');};
   await send('Page.navigate',{url:'about:blank'});
   await waitFor(`location.href==='about:blank'&&document.readyState==='complete'`);
   await send('Page.navigate',{url:process.env.YOKE_FEATURES_ORIGIN?process.env.YOKE_FEATURES_ORIGIN+'/features':origin+'/features.html'});
   // Defer scripts finish before complete; the blank page prevents reusing the prior width's DOM.
   await waitFor(`document.readyState==='complete'&&!![...document.querySelectorAll('.demo-host')].find(h=>h.shadowRoot?.querySelector('[data-demo="board"]'))?.shadowRoot.querySelector('[data-demo="board"] .card')`);
   const inspect=`(()=>{const roots=[document,...[...document.querySelectorAll('*')].filter(e=>e.shadowRoot).map(e=>e.shadowRoot)];return roots.flatMap(r=>[...r.querySelectorAll('*')].flatMap(e=>{const text=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('');return [text,...['title','aria-label','aria-description','alt','placeholder'].map(a=>e.getAttribute(a)||'')].filter(t=>/srch-\\d+/.test(t))}))})()`;
   assert.deepEqual(await evaluate(inspect),[]);
   const cards=await evaluate(`(()=>{const b=[...document.querySelectorAll('.demo-host')].map(h=>h.shadowRoot?.querySelector('[data-demo="board"]')).find(Boolean);return [...b.querySelectorAll('.card')].map(c=>({id:c.dataset.card,label:c.querySelector('.chip').textContent}))})()`);
   assert.equal(cards.length,10);
   for(const card of cards){
    const label=card.id.replace('srch-',['srch-41','srch-50'].includes(card.id)?'epic-':'task-');assert.equal(card.label,label);
    const drawer=await evaluate(`(()=>{const b=[...document.querySelectorAll('.demo-host')].map(h=>h.shadowRoot?.querySelector('[data-demo="board"]')).find(Boolean);b.querySelector('[data-card="${card.id}"]').click();return {hidden:b.querySelector('.drawer').hidden,label:b.querySelector('.drawer-head .chip').textContent}})()`);
    if(card.id==='srch-44'){
     // An opened card's Discussion marks its comment and its reply; app-ui.css lines them all up at the left.
     const lines=await evaluate(`(()=>{const b=[...document.querySelectorAll('.demo-host')].map(h=>h.shadowRoot?.querySelector('[data-demo="board"]')).find(Boolean);return [...b.querySelectorAll('.drawer .discussion-line')].map(l=>[l.className,getComputedStyle(l).marginLeft])})()`);
     assert.deepEqual(lines,[['discussion-line card-comment','0px'],['discussion-line','0px'],['discussion-line reply','0px']]);
     // The app pads the panel's parts, not the panel, so a part left out of them touches the edge.
     const insets=await evaluate(`(()=>{const b=[...document.querySelectorAll('.demo-host')].map(h=>h.shadowRoot?.querySelector('[data-demo="board"]')).find(Boolean);const d=b.querySelector('.drawer').getBoundingClientRect();return ['.drawer-head','h2','dl','.card-discussion'].filter(s=>{const r=b.querySelector('.drawer '+s).getBoundingClientRect();return r.left-d.left<12||d.right-r.right<12})})()`);
     assert.deepEqual(insets,[]);
    }
    assert.equal(drawer.hidden,false);assert.equal(drawer.label,label);assert.deepEqual(await evaluate(inspect),[]);
   }
   const plan=await evaluate(`(()=>{const r=[...document.querySelectorAll('.demo-host')].map(h=>h.shadowRoot).find(r=>r?.querySelector('.msg .bead-pill'));const p=r?.querySelector('.msg .bead-pill');return p?{text:p.textContent,display:getComputedStyle(p).display,dotWidth:getComputedStyle(p.querySelector('.dot')).width,priority:p.querySelector('.prio').textContent}:null})()`);
   assert.ok(plan);assert.equal(plan.text,'task-41P2');assert.equal(plan.display,'inline-flex');assert.equal(plan.dotWidth,'7px');assert.equal(plan.priority,'P2');
   if(process.env.YOKE_SCREENSHOTS){
    await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});
    for(const [name,selector] of [['board','[data-demo="board"]'],['plan','.msg .bead-pill'],['selection','.sel-tag']]){
     await evaluate(`(()=>{const e=[...document.querySelectorAll('.demo-host')].map(h=>h.shadowRoot?.querySelector('${selector}')).find(Boolean);e.scrollIntoView({block:'center',behavior:'instant'})})()`);await sleep(150);
     const {data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(`${process.env.YOKE_SCREENSHOTS}/features-${name}-${width}.png`,Buffer.from(data,'base64'));
    }
   }
  }
 });
});
