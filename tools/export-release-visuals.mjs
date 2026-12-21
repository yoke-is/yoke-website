// Export the app's real What's new content and reduced-motion frames for the site and email.
// Start the app's dev mock in headless-only mode, then:
// YOKE_APP_DIR=/checkout YOKE_APP_URL=http://127.0.0.1:PORT PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs \
//   node tools/export-release-visuals.mjs v0.1.10 /path/to/annotated-notes.md
// CHROME may select a cached Chrome binary. Nothing is sent to subscribers.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const [tag, notesFile] = process.argv.slice(2);
if (!/^v\d+(?:\.\d+)*$/.test(tag ?? '') || !notesFile || !process.env.YOKE_APP_DIR || !process.env.YOKE_APP_URL) throw Error('Need a release tag, annotated notes file, YOKE_APP_DIR and YOKE_APP_URL');
const url = new URL(process.env.YOKE_APP_URL);
if (!['127.0.0.1','localhost','[::1]'].includes(url.hostname)) throw Error('Use a local dev-mock server');
const app = resolve(process.env.YOKE_APP_DIR);
const source = execFileSync('git',['-C',app,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if (execFileSync('git',['-C',app,'status','--porcelain'],{encoding:'utf8'}).trim()) throw Error('Export from a clean app checkout');
const out = fileURLToPath(new URL('../public/release-visuals/',import.meta.url));
const manifestFile=join(out,`${tag}.json`);
try { await access(manifestFile); throw Error(`Release ${tag} already exported; keep published content immutable`); } catch(e) { if(e.code!=='ENOENT') throw e; }
const notes = await readFile(notesFile,'utf8');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.CHROME ? {executablePath:process.env.CHROME} : {})});
try {
  const page=await browser.newPage({viewport:{width:1000,height:800},deviceScaleFactor:2,reducedMotion:'reduce'});
  await page.goto(new URL('/dev/mock.html',url).href);
  await page.locator('.window').waitFor({timeout:15000});
  const hasCaptures=existsSync(join(app,'src/components/releaseCaptures.ts'));
  await page.evaluate(async(hasCaptures)=>{
    const host=document.createElement('div');host.id='release-export';
    host.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;background:white;width:640px';
    document.body.append(host);
    window.exportDemos=await import('/src/components/whatsNewDemos.ts');
    window.exportNotes=await import('/src/components/releaseNotes.ts');
    // Older app checkouts have no per-release captures; their bullets all use animated demos.
    window.exportCaptures=hasCaptures ? await import('/src/components/releaseCaptures.ts') : null;
  },hasCaptures);
  await page.waitForFunction(()=>[...document.styleSheets].some(s=>{try{return [...s.cssRules].some(r=>r.selectorText==='.demo-agent-logos .agent .now')}catch{return false}}));
  // The tag picks the release's own captures, which replace a bullet's animated demo in the app.
  const data=await page.evaluate(({notes,tag})=>{
    const sections=window.exportNotes.releaseNotes(notes,tag).filter(el=>el.matches('.notes-section'));
    const demoId=(scene)=>scene?.dataset.capture||scene?.className.match(/\bdemo-(?!scene\b|sketch\b|capture\b)([a-z0-9-]+)/)?.[1]||null;
    return sections.map(el=>({key:el.dataset.section,title:el.querySelector('h3').textContent,banner:null,bullets:[...el.querySelectorAll('li')].filter(li=>!li.closest('.demo-scene')).map(li=>({text:(li.querySelector('.demo-words')||li).textContent.trim(),demo:demoId(li.querySelector('.demo-scene'))}))}));
  },{notes,tag});
  if(!data.length) throw Error('No release sections found in annotated notes');
  await mkdir(join(out,source),{recursive:true});
  const captured=await page.evaluate((tag)=>{
    const c=window.exportCaptures;
    return c ? c.BUNDLED_CAPTURES.images.filter(i=>c.captureFor(c.BUNDLED_CAPTURES,tag,i.id)).map(i=>i.id) : [];
  },tag);
  const known=new Set([...await page.evaluate(()=>window.exportDemos.DEMO_IDS),...captured]);
  const images={};
  // Only the demos this release's notes mark are exported; nothing else would reference them.
  const ids=[...new Set([...notes.matchAll(/<!--\s*demo:\s*([a-z0-9][a-z0-9-]*)\s*-->/g)].map(m=>m[1]))];
  for(const id of ids) if(!known.has(id)) throw Error(`Unknown demo ID: ${id}`);
  for(const id of ids) {
    images[id]=await capture('demo',id);
    if(!images[id]) throw Error(`Demo did not render: ${id}`);
  }
  for(const section of data){
    section.banner=await capture('banner',section.key);
    // A banner is decoration for its heading: blocked images and screen readers get the title.
    if(section.banner) section.banner.alt=section.title;
    for(const bullet of section.bullets) bullet.demo=bullet.demo ? {id:bullet.demo,...images[bullet.demo]} : null;
  }
  await writeFile(manifestFile,JSON.stringify({tag,source,sections:data},null,2)+'\n');
  console.log(`Exported ${ids.length} demo PNGs, ${data.filter(s=>s.banner).length} banners, ${data.length} sections: ${manifestFile}`);
  async function capture(kind,id){
    const info=await page.evaluate(({kind,id,tag})=>{
      const c=window.exportCaptures, shot=kind==='demo'&&c?c.captureFor(c.BUNDLED_CAPTURES,tag,id):null;
      const el=shot?c.captureScene(shot):kind==='demo'?window.exportDemos.demo(id):window.exportDemos.sectionBanner(id);
      if(!el) return null;
      const host=document.getElementById('release-export');host.replaceChildren(el);
      const r=el.getBoundingClientRect();
      return {alt:el.getAttribute('aria-label')||id,width:Math.round(r.width),height:Math.round(r.height)};
    },{kind,id,tag});
    if(!info) return null;
    // Captures and section artwork are images; a screenshot taken before they decode is blank.
    await page.evaluate(async()=>{await Promise.all([...document.querySelectorAll('#release-export img')].map(i=>{i.loading='eager';return i.decode().catch(()=>{throw Error(`Image failed to decode: ${i.src}`)})}));await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
    const ready=await page.evaluate(()=>{const el=document.querySelector('#release-export > *');return !el.matches('.demo-agent-logos')||getComputedStyle(el.querySelector('.now')).display==='none'});
    if(!ready) throw Error('Demo stylesheet did not settle');
    // Banners are drawings a full email column wide: as JPEG one weighs about a tenth of the PNG.
    const ext=kind==='banner'?'jpg':'png', file=`${kind}-${id}.${ext}`;
    const path=`/release-visuals/${source}/${file}`;
    const shot=await page.locator('#release-export > *').screenshot({path:join(out,source,file),timeout:10000,...(ext==='jpg'?{type:'jpeg',quality:82}:{})});
    // The box measured above rounds a fractional edge; the screenshot rounds it up. Its pixels decide.
    const [w,h]=pixels(shot);
    return {src:path,...info,width:w/2,height:h/2};
  }
  function pixels(buf){
    if(buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a') return [buf.readUInt32BE(16),buf.readUInt32BE(20)];
    for(let i=2;i<buf.length;){
      const marker=buf[i+1];
      if(marker===0xc0||marker===0xc2) return [buf.readUInt16BE(i+7),buf.readUInt16BE(i+5)];
      i+=2+buf.readUInt16BE(i+2);
    }
    throw Error('Unreadable screenshot size');
  }
}finally{await browser.close();}
