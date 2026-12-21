import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withBrowser,chromePath} from './browser.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
if(process.env.CI&&!chromePath)throw new Error('CI requires Chrome for accent rendering checks');

test('docs callouts keep a plain fill without a left accent at desktop and phone widths',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  for(const width of [1440,390]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   await send('Page.navigate',{url:(process.env.YOKE_ACCENT_ORIGIN||origin)+'/docs/chat-and-board.html'});
   for(let n=0;n<200;n++){if(await evaluate(`!!document.querySelector('.callout')&&!!document.querySelector('link[href="/docs.css"]')?.sheet`))break;await sleep(30);}
   const state=await evaluate(`(()=>{const c=document.querySelector('.callout');c.scrollIntoView({block:'center',behavior:'instant'});const s=getComputedStyle(c),b=c.getBoundingClientRect();return {url:location.href,left:s.borderLeftWidth,background:s.backgroundColor,shadow:s.boxShadow,width:b.width,height:b.height,viewport:innerWidth}})()`);
   assert.equal(state.left,'0px');assert.equal(state.background,'rgb(255, 251, 239)');assert.equal(state.shadow,'none');assert.ok(state.width>0&&state.height>0);assert.equal(state.viewport,width);
   await sleep(100);
   if(process.env.YOKE_SCREENSHOTS){await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});const {data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(`${process.env.YOKE_SCREENSHOTS}/docs-callout-${width}.png`,Buffer.from(data,'base64'));}
   console.log(JSON.stringify(state));
  }
 });
});

test('generated app styles render flat prompt, quote, rank and Memory states',{skip:!chromePath,timeout:30000},async()=>{
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  await send('Page.navigate',{url:origin+'/features.html'});
  for(let n=0;n<100;n++){if(await evaluate(`!!document.querySelector('#app-demo')?.shadowRoot?.querySelector('.chapters button')`))break;await sleep(30);}
  await evaluate(`(()=>{const host=document.createElement('section');host.id='accent-states';const r=host.attachShadow({mode:'open'});r.innerHTML='<link rel="stylesheet" href="/app-ui.css"><div class="yk" style="display:block;position:relative;width:360px;height:auto;overflow:visible;padding:20px"><div class="msg other" data-check>Another message</div><div class="attach-note permission" data-check>Attachment permission</div><div class="agent-prompt" data-check>Agent question</div><div class="board-view"><div class="rank-menu" style="position:static"><button aria-checked="true" data-check>Selected rank</button></div></div><div class="memory" style="display:block"><div class="mem-edit" data-check>Editing a memory</div><div class="mem-row on" data-check>Selected memory</div><button class="mem-thought-select mem-plex-focus mem-thought-active" aria-current="true" data-check>Active thought</button></div></div>';document.body.replaceChildren(host)})()`);
  for(let n=0;n<100;n++){if(await evaluate(`!!document.querySelector('#accent-states').shadowRoot.querySelector('link').sheet`))break;await sleep(30);}
  const states=await evaluate(`[...document.querySelector('#accent-states').shadowRoot.querySelectorAll('[data-check]')].map(e=>{const s=getComputedStyle(e),b=e.getBoundingClientRect();return {name:e.textContent,left:s.borderLeftWidth,right:s.borderRightWidth,shadow:s.boxShadow,background:s.backgroundColor,width:b.width,height:b.height}})`);
  assert.equal(states.length,7);
  // Collect every fixture's problems before asserting, so one failure can't hide the next.
  const problems=states.flatMap((state,i)=>[
   state.left!==state.right&&`left border ${state.left} vs right ${state.right}`,
   !(state.width>0&&state.height>0)&&`size ${state.width}x${state.height}`,
   !(state.shadow==='none'||!state.shadow.includes('3px 0px'))&&`shadow ${state.shadow}`,
   i>=3&&state.background==='rgba(0, 0, 0, 0)'&&'no background',
  ].filter(Boolean).map(p=>`${state.name}: ${p}`));
  assert.deepEqual(problems,[]);
  if(process.env.YOKE_SCREENSHOTS){const {data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(`${process.env.YOKE_SCREENSHOTS}/generated-state-probes.png`,Buffer.from(data,'base64'));}
 });
});
