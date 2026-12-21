import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withBrowser,chromePath} from './browser.mjs';
import {renderPage,validEntry} from '../src/changelog.js';

if(process.env.CI&&!chromePath)throw new Error('CI requires Chrome for changelog framing checks');

test('Board, Security and Fixes render without source cropping inside the wide band at desktop and phone widths',{skip:!chromePath,timeout:30000},async()=>{
 const entries=['board','security','fixes'].map((key,i)=>validEntry({sha:String(i+1).repeat(40),title:key,summary:'Scene framing',shippedAt:'2026-12-14T12:00:00Z',changeType:key==='fixes'?'bug_fix':'feature',categories:[key]}));
 const html=`<main class="wrap changelog">${renderPage(entries,[])}</main>`;
 await withBrowser(async({origin,send,evaluate,sleep})=>{
  await send('Page.navigate',{url:origin+'/'});
  for(let n=0;n<200;n++){if(await evaluate(`document.readyState==='complete'&&!!document.querySelector('link[href="/styles.css"]')?.sheet`))break;await sleep(30);}
  assert.ok(await evaluate(`!!document.querySelector('link[href="/styles.css"]')?.sheet`),'site stylesheet loaded');
  await evaluate(`document.body.innerHTML=${JSON.stringify(html)}`);
  await evaluate(`Promise.all([...document.querySelectorAll('.cl-banner img')].map(n=>{n.loading='eager';return n.decode()}))`);
  const problems=[];
  for(const width of [1440,390]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
   const scenes=await evaluate(`[...document.querySelectorAll('.cl-banner img')].map(n=>{const b=n.getBoundingClientRect(),s=getComputedStyle(n);const scale=Math.max(b.width/n.naturalWidth,b.height/n.naturalHeight);return{key:n.closest('[data-section]').dataset.section,ratio:b.width/b.height,croppedHeight:n.naturalHeight-b.height/scale,croppedWidth:n.naturalWidth-b.width/scale,fit:s.objectFit}})`);
   assert.equal(scenes.length,3);
   for(const scene of scenes){
    assert.ok(Math.abs(scene.ratio-760/260)<0.01,`${scene.key} retains band at ${width}px`);
    if(scene.croppedHeight>=1||scene.croppedWidth>=1)problems.push(`${scene.key} loses ${scene.croppedHeight.toFixed(1)} vertical / ${scene.croppedWidth.toFixed(1)} horizontal source pixels at ${width}px`);
   }
  }
  assert.deepEqual(problems,[]);
 });
});
