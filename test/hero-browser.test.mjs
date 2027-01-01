import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromePath,withBrowser} from './browser.mjs';

if (process.env.CI && !chromePath) throw new Error('CI requires Chrome for chapter behavior tests');

test('chapter buttons seek reproducible states in headless Chrome', {skip:chromePath ? false : 'Chrome is not installed',timeout:30000}, async () => {
  await withBrowser(async ({origin,send,evaluate,errors,sleep}) => {
    for (const reduced of [true,false]) {
      await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]});
      for (const width of [1440,390]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
        await send('Page.navigate',{url:'about:blank'});
        for (let i=0;i<100 && await evaluate('location.href')!=='about:blank';i++) await sleep(10);
        await send('Page.navigate',{url:origin});
        for (let i=0;i<100;i++) {
          if (await evaluate('(() => {const r=document.querySelector("#app-demo")?.shadowRoot; return !!r?.querySelector(".hero-window") && [...r.querySelectorAll("link")].every(l=>l.sheet);})()')) break;
          await sleep(30);
        }
        await evaluate('document.querySelector("#app-demo").scrollIntoView({behavior:"instant",block:"center"})');
        const counts = await evaluate('document.querySelector("#app-demo").shadowRoot.querySelectorAll(".chapters button").length');
        assert.equal(counts,7,'all seven chapters are buttons');
        for (const chapter of [5,0,4,2,6,1,3,5]) {
          const state = await evaluate(`(() => {
            const r=document.querySelector('#app-demo').shadowRoot;
            const button=r.querySelectorAll('.chapters button')[${chapter}];
            button.click();
            const win=r.querySelector('.hero-window');
            return {current:button.getAttribute('aria-current'),tab:win.dataset.tab,
              agents:win.querySelectorAll('[data-agent]').length,
              speak:win.querySelector('[data-mode="speak"]').getAttribute('aria-pressed'),
              mic:win.querySelector('[data-mode="speak"]').dataset.mic||'',
              meter:getComputedStyle(win.querySelector('[data-listen]')).display!=='none',
              menu:(()=>{const m=win.querySelector('[data-prio-menu]');return m.hidden?null:{checked:m.querySelector('[aria-checked="true"]').dataset.p,fits:(()=>{const a=m.getBoundingClientRect(),box=r.querySelector('.stage-box').getBoundingClientRect();return a.width>0&&a.left>=box.left-1&&a.right<=box.right+1&&a.bottom<=box.bottom+1;})()};})(),
              methods:win.querySelectorAll('[data-method]').length,
              learn:(()=>{const l=r.querySelector('[data-learn]');return {shown:!l.hidden&&l.getBoundingClientRect().height>0,href:l.querySelector('a').getAttribute('href'),text:l.querySelector('a').textContent};})(),
              composer:win.querySelector('[data-composer]').value,
              messages:win.querySelector('[data-thread]').textContent,
              memories:win.querySelectorAll('.mem-timeline .mem-card').length,
              visibleButtons:[...r.querySelectorAll('.chapters button')].filter(b=>b.getBoundingClientRect().width>0).length,
              pause:r.querySelector('.pause').textContent,
              bar:getComputedStyle(win.querySelector('.app-bar')).display,
              memoryIconWidth:parseFloat(getComputedStyle(win.querySelector('[data-tab="memory"] svg')).width),
              tabs:[...win.querySelectorAll('.view-toggle [aria-pressed="true"]')].map(b=>b.textContent.trim()),
              memoryRow:win.querySelector('.side [data-tab="memory"]').getAttribute('aria-current'),
              memoryViews:[...win.querySelectorAll('.mem-graph,.mem-history')].filter(v=>v.getBoundingClientRect().height>0).map(v=>v.className)};
          })()`);
          assert.equal(state.current,'step',`chapter ${chapter}`);
          assert.equal(state.visibleButtons,7,'mobile keeps every chapter available');
          assert.equal(state.pause,'Play','seeking pauses on the selected moment');
          assert.equal(state.bar,'flex','current app bar styling applies');
          assert.equal(state.memoryIconWidth,20,'Memory icon in the sidebar has the app size');
          if (chapter===5) assert.deepEqual(state.memoryViews,['mem-graph'],'Memory shows one view at a time');
          assert.equal(state.tab,{4:'board',5:'memory',6:'deploy'}[chapter]||'chat');
          assert.deepEqual(state.tabs,{4:['Build'],5:[],6:['Ship']}[chapter]||['Discuss'],'the open view’s tab, and no other, is pressed');
          assert.equal(state.memoryRow,chapter===5?'page':null,'the sidebar marks Memory only in its chapter');
          assert.equal(state.learn.shown,true,'the playing chapter shows its Learn more link');
          assert.equal(state.learn.text,'Learn more');
          assert.equal(state.learn.href,['/features#rooms','/features#voice','/features#concierge','/features#agents','/features#board','/features#sparkle','/features#deploy'][chapter]);
          if (chapter===0) {assert.match(state.messages,/Lena Ortiz[\s\S]*Marcus Webb/); assert.equal(state.composer,''); assert.equal(state.meter,false);}
          if (chapter===1) {assert.equal(state.speak,'true'); assert.equal(state.mic,'live'); assert.equal(state.meter,true); assert.match(state.composer,/^Fresher news/); assert.doesNotMatch(state.messages,/Fresher news/);}
          if (chapter===2 || chapter===3) assert.equal(state.agents,2);
          if (chapter===4) assert.deepEqual(state.menu,{checked:'1',fits:true});
          if (chapter===5) {assert.equal(state.memories,4); assert.equal(state.composer,''); assert.equal(state.menu,null);}
          if (chapter===6) assert.equal(state.methods,2);
          if (process.env.YOKE_SCREENSHOTS) {
            await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});
            const {data}=await send('Page.captureScreenshot',{format:'png'});
            await writeFile(join(process.env.YOKE_SCREENSHOTS,`chapter-${chapter}-${width}-${reduced?'reduced':'motion'}.png`),Buffer.from(data,'base64'));
          }
        }
        if (!reduced) {
          await evaluate(`document.querySelector('#app-demo').scrollIntoView({behavior:'instant',block:'center'})`);
          await sleep(50);
          await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelector('.pause').click()`);
          await sleep(100);
          const replaying = await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelector('.stage').getAnimations({subtree:true}).filter(a => ['hd-in','hd-swap'].includes(a.animationName) && a.playState === 'running').length`);
          assert.equal(replaying,0,'Play after a seek does not replay settled entrances');
          const memory = () => evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot;return {pressed:[...r.querySelectorAll('[data-mem-view][aria-pressed="true"]')].map(b=>b.textContent),shown:[...r.querySelectorAll('.mem-graph,.mem-history')].filter(v=>v.getBoundingClientRect().height>0).map(v=>v.className)};})()`);
          const timeline = {pressed:['Timeline'],shown:['mem-history']};
          let now = await memory();
          for (let i=0;i<60 && now.pressed[0]!=='Timeline';i++) {await sleep(30); now = await memory();}
          assert.deepEqual(now,timeline,'playing on, Memory goes from its Graph to its Timeline by itself');
          await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelector('.pause').click()`);
        }
        assert.deepEqual(errors,[],'demo has no uncaught JavaScript errors');
        if (process.env.YOKE_SCREENSHOTS) {
          await mkdir(process.env.YOKE_SCREENSHOTS,{recursive:true});
          await evaluate('document.querySelector("#app-demo").scrollIntoView({behavior:"instant",block:"center"})');
          await sleep(150);
          const {data}=await send('Page.captureScreenshot',{format:'png'});
          await writeFile(join(process.env.YOKE_SCREENSHOTS,`memory-${width}-${reduced?'reduced':'motion'}.png`),Buffer.from(data,'base64'));
        }
      }
    }
  });
});

test('the Memory chapter shows connected thoughts, then a unified saved and chat timeline', {skip:!chromePath,timeout:30000}, async () => {
  await withBrowser(async ({origin,send,evaluate,sleep}) => {
    for(const width of [1440,390])for(const path of ['/','/features.html']){
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
      await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
      const waitFor=async(predicate)=>{for(let n=0;n<200;n++){if(await evaluate(predicate))return;await sleep(30);}throw new Error('Memory preview did not become ready');};
      await send('Page.navigate',{url:'about:blank'});
      await waitFor(`location.href==='about:blank'&&document.readyState==='complete'`);
      await send('Page.navigate',{url:(process.env.YOKE_MEMORY_ORIGIN||origin)+path});
      await waitFor(`document.readyState==='complete'&&!!document.querySelector('#app-demo')?.shadowRoot?.querySelector('.chapters button')`);
      await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelectorAll('.chapters button')[4].click()`);
      assert.equal(await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelector('[data-node="cap"]').hasAttribute('hidden')&&document.querySelector('#app-demo').shadowRoot.querySelector('[data-connection="cap"]').hasAttribute('hidden')`),true);
      await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelectorAll('.chapters button')[5].click()`);
      await waitFor(`document.querySelector('#app-demo').shadowRoot.querySelector('[data-mem-count]').textContent==='4 saved or found memories'`);
      await evaluate(`document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))`);
      assert.equal(await evaluate(`document.querySelector('#app-demo').shadowRoot.querySelector('[data-node="cap"]').hasAttribute('hidden')||document.querySelector('#app-demo').shadowRoot.querySelector('[data-connection="cap"]').hasAttribute('hidden')`),false);
      const layout=await evaluate(`(()=>{const r=document.querySelector('#app-demo').shadowRoot;r.querySelectorAll('.chapters button')[5].click();document.querySelector('#app-demo').scrollIntoView({block:'center',behavior:'instant'});const m=r.querySelector('.mem-project-plex'),h=r.querySelector('.mem-history'),b=r.querySelector('.mem-body');const credit=h.querySelector('.mem-card .mem-credit').getBoundingClientRect().bottom,end=h.querySelector('.mem-timeline').getBoundingClientRect().bottom;b.dataset.memBody='graph';const boxes=[...m.querySelectorAll('[data-node]')].map(e=>e.getBoundingClientRect()),box=m.getBoundingClientRect();return {inside:boxes.every(r=>r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1),overlaps:boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)),firstCreditBottom:credit,timelineBottom:end,map:!!m,mapHeight:m?.getBoundingClientRect().height,visibleNodes:m?[...m.querySelectorAll("[data-node]")].filter(n=>n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0).length:0,nodes:m?.querySelectorAll('[data-node]').length,paths:m?.querySelectorAll('path').length,legacy:!!r.querySelector('.mem-lists,.mem-saved'),shown:['graph','timeline'].filter(v=>{b.dataset.memBody=v;const full=(v==='graph'?m:h).getBoundingClientRect().height,other=(v==='graph'?h:m).getBoundingClientRect().height;return full>100&&!other;}),history:!!h?.querySelector('.mem-row.saved'),cards:h?.querySelectorAll('.mem-card').length,credit:h?.textContent.includes('Lena Ortiz')}})()`);
      assert.equal(layout.inside,true);assert.equal(layout.overlaps,false);assert.ok(layout.firstCreditBottom<=layout.timelineBottom+1,JSON.stringify(layout));assert.equal(layout.map,true);assert.ok(layout.mapHeight>100);assert.ok(layout.visibleNodes>=5);assert.ok(layout.nodes>=5);assert.ok(layout.paths>=4);assert.equal(layout.legacy,false);assert.deepEqual(layout.shown,['graph','timeline']);assert.equal(layout.history,true);assert.equal(layout.cards,4);assert.equal(layout.credit,true);
    }
  });
});

test('the chapter row and Learn more line keep one height as chapters change', {skip:!chromePath,timeout:30000}, async () => {
  await withBrowser(async ({origin,send,evaluate,sleep}) => {
    for (const width of [360,600,1100]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
      await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
      await send('Page.navigate',{url:'about:blank'});
      for (let i=0;i<100 && await evaluate('location.href')!=='about:blank';i++) await sleep(10);
      await send('Page.navigate',{url:origin});
      for (let i=0;i<100;i++) {
        if (await evaluate('(() => {const r=document.querySelector("#app-demo")?.shadowRoot; return !!r?.querySelector(".chapters button") && [...r.querySelectorAll("link")].every(l=>l.sheet);})()')) break;
        await sleep(30);
      }
      await evaluate('document.fonts.ready');
      const heights = await evaluate(`(async () => {
        const r=document.querySelector('#app-demo').shadowRoot, out=[];
        for (const b of r.querySelectorAll('.chapters button')) {
          b.click();
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          out.push(Math.round(document.querySelector('#app-demo').getBoundingClientRect().height));
        }
        return out;
      })()`);
      assert.equal(heights.length,7,'every chapter measured');
      assert.equal(new Set(heights).size,1,`${width}px: ${heights.join(', ')}`);
    }
  });
});

// The chapter row's line count at a viewport width on macOS: each entry is the widest viewport with
// that many lines. With animation on, the 65px Pause button sits beside the row; under reduced motion
// it is gone.
const ROW_STEPS = {
  'no-preference': [[1122,2],[614,3],[504,4],[418,5],[361,6],[324,7]],
  reduce: [[1041,2],[524,3],[414,4],[335,5]],
};
const rowsAt = (motion, width) => ROW_STEPS[motion].reduce((n, [max, rows]) => width <= max ? rows : n, 1);

// Both sides of every step and of the window's size changes (800 and 600px viewports), plus wide and
// phone widths. The wide font stands in for another platform's system font: the chapters' fixed
// widths keep the row's wrap points and the labels shrink to fit them, so the hold still fits. A
// classic scrollbar (Windows, Linux) narrows the demo.
test('the space held before the script runs is the height the demo draws at', {skip:!chromePath,timeout:120000}, async () => {
  await withBrowser(async ({origin,send,evaluate,sleep}) => {
    for (const motion of ['no-preference','reduce']) {
      const widths = [1440, 800, 799, 600, 599, 560, ...ROW_STEPS[motion].flatMap(([max]) => [max + 1, max])];
      for (const variant of ['', 'wide font', 'classic scrollbar']) for (const width of widths) {
        await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
        await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
        await send('Page.navigate',{url:'about:blank'});
        for (let i=0;i<100 && await evaluate('location.href')!=='about:blank';i++) await sleep(10);
        await send('Page.navigate',{url:origin});
        for (let i=0;i<100;i++) {
          if (await evaluate('(() => {const r=document.querySelector("#app-demo")?.shadowRoot; return !!r?.querySelector(".chapters button") && [...r.querySelectorAll("link")].every(l=>l.sheet);})()')) break;
          await sleep(30);
        }
        await evaluate('document.fonts.ready');
        const {held,drawn,rows,afterToggle,fits,size} = await evaluate(`(async () => {
          const live=document.querySelector('#app-demo'), r=live.shadowRoot;
          const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          if (${JSON.stringify(variant)} === 'wide font') { const s=document.createElement('style'); s.textContent='.under, .pause { font-family: Verdana, "DejaVu Sans", monospace !important; }'; r.append(s); await frame(); await frame(); }
          if (${JSON.stringify(variant)} === 'classic scrollbar') { const s=document.createElement('style'); s.textContent='html { overflow-y: scroll; } ::-webkit-scrollbar { width: 15px; }'; document.head.append(s); await frame(); await frame(); }
          r.querySelector('.chapters button').click();
          await frame();
          const empty=document.createElement('div'); empty.className='hero-demo'; live.after(empty);
          const held=empty.getBoundingClientRect().height; empty.remove();
          const rows=new Set([...r.querySelectorAll('.chapters li')].map(li => Math.round(li.getBoundingClientRect().top))).size;
          const drawn=live.getBoundingClientRect().height;
          let afterToggle=drawn;
          const pause=r.querySelector('.pause');
          if (!pause.hidden) { pause.click(); await frame(); afterToggle=live.getBoundingClientRect().height; pause.click(); }
          const fits=[...r.querySelectorAll('.chapters button')].every(b => b.firstElementChild.getBoundingClientRect().width <= b.clientWidth + 0.5);
          return {held, drawn, rows, afterToggle, fits, size: parseFloat(getComputedStyle(r.querySelector('.chapters')).fontSize)};
        })()`);
        const at = `${motion} ${width}px${variant ? ` (${variant})` : ''}`;
        // The table is in viewport widths with macOS's overlay scrollbars; a classic scrollbar (Linux CI)
        // narrows the row, and the hold follows the demo's own width, so there only held = drawn applies.
        if (process.platform === 'darwin' && variant !== 'classic scrollbar') assert.equal(rows, rowsAt(motion, width), `${at}: chapter rows`);
        assert.ok(fits, `${at}: every chapter label fits its slot (${size}px)`);
        // The slots are macOS's system-font widths; another platform's system font may shrink to fit.
        if (variant !== 'wide font' && process.platform === 'darwin') assert.equal(size, 13, `${at}: the system font keeps 13px labels`);
        assert.ok(Math.abs(drawn - held) <= 2, `${at}: held ${held.toFixed(1)}, drawn ${drawn.toFixed(1)}`);
        assert.equal(afterToggle, drawn, `${at}: Pause and Play leave the height alone`);
      }
    }
  });
});

test('hovering a chapter underlines its name', {skip:!chromePath,timeout:30000}, async () => {
  await withBrowser(async ({origin,send,evaluate,sleep}) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await send('Page.navigate',{url:origin});
    for (let i=0;i<100;i++) {
      if (await evaluate('(() => {const r=document.querySelector("#app-demo")?.shadowRoot; return !!r?.querySelector(".chapters button") && [...r.querySelectorAll("link")].every(l=>l.sheet);})()')) break;
      await sleep(30);
    }
    const label = 'document.querySelector("#app-demo").shadowRoot.querySelectorAll(".chapters button span")[2]';
    const {x,y} = await evaluate(`(() => {${label}.scrollIntoView({block:'center'}); const b=${label}.getBoundingClientRect(); return {x:b.x+b.width/2, y:b.y+b.height/2};})()`);
    assert.equal(await evaluate(`getComputedStyle(${label}).textDecorationLine`), 'none');
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
    await sleep(50);
    assert.equal(await evaluate(`getComputedStyle(${label}).textDecorationLine`), 'underline');
  });
});
