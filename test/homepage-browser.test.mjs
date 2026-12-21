import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {withBrowser,chromePath} from './browser.mjs';

test('homepage download marks and named canvas cursors render at desktop and phone widths', {skip:!chromePath,timeout:30000}, async () => {
 await withBrowser(async ({origin,send,evaluate,sleep}) => {
  for(const width of [1440,390]) {
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   await send('Page.navigate',{url:origin});await sleep(700);
   const state=await evaluate(`(() => ({marks:document.querySelectorAll('[data-download-link] .apple-mark').length,note:document.body.textContent.includes('macOS 13+'),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,navAligned:(()=>{const a=document.querySelector('.nav-cta'),s=a.querySelector('svg'),ar=a.getBoundingClientRect(),sr=s.getBoundingClientRect();return Math.abs(ar.top+ar.height/2-sr.top-sr.height/2)<3})(),cursors:[...document.querySelectorAll('.canvas-cursor')].map(e=>({name:e.textContent,width:e.getBoundingClientRect().width})),paths:document.querySelectorAll('.freehand path').length}))()`);
   assert.equal(state.marks,3);assert.equal(state.note,false);assert.equal(state.overflow,false);assert.equal(state.navAligned,true,'header icon stays beside its label');
   assert.equal(state.cursors.length,2);assert.ok(state.cursors.every(e=>e.width>40&&e.name.trim()));assert.ok(state.paths>=5);
   if(process.env.YOKE_SCREENSHOTS) {
    await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});
    for(const selector of ['#hero-title','.shared-canvas','.app-example']) {
     await evaluate(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);await sleep(100);
     const {data}=await send('Page.captureScreenshot',{format:'png'});
     await writeFile(`${process.env.YOKE_SCREENSHOTS}/home-${selector.replace(/[^a-z]/g,'')}-${width}.png`,Buffer.from(data,'base64'));
    }
   }
  }
 });
});
