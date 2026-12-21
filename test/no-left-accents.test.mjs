import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

// These neutral lines separate panes/controls or form a spine: the changelog's timeline, the Swarms tree's trunk.
const dividers=new Map([
 ['app-ui.css:.yk .panel','1px solid var(--rule)'],
 ['features-demo.css:.frame-chat .panel','1px solid var(--rule)'],
 ['hero-demo.css:.hero-window .panel','1px solid var(--rule)'],
 ['features-demo.css:.yk.frame-board .board-view .lane','1px solid var(--b-rule)'],
 ['hero-demo.css:.yk .view-board.board-view .lane','1px solid var(--b-rule)'],
 ['app-ui.css:.yk .live-view','1px solid var(--rule)'],
 ['app-ui.css:.yk .board-view .lane','1px solid var(--b-rule)'],
 ['app-ui.css:.yk .board-view .drawer','1px solid var(--b-rule)'],
 ['app-ui.css:.yk .memory .mem-filter button + button','1px solid var(--rule)'],
 ['app-ui.css:.yk .side-panel','1px solid var(--rule)'],
 ['app-ui.css:.yk .swarm-branches','1px solid var(--rule)'],
 ['styles.css:.timeline','2px solid var(--rule)'],
 // The app's quotes carry an amber bar on purpose (yoke-is/yoke#1773), and the Features page shows the app as it is.
 ['app-ui.css:.yk .md-quote','3px solid var(--amber)'],
 ['app-ui.css:.yk .reply-quote-text','3px solid var(--amber)'],
 ['app-ui.css:.yk .vc-text .vc-quote','inset 3px 0 0 var(--amber, #ffb200)'],
]);
function violations(body,divider){
 const bad=[];
 for(const [,property,value] of body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)){
  if(/^border-(left|inline-start)(-|$)/.test(property)){
   const off=/^(?:0(?:px)?|none|transparent)(?:\s|$)/.test(value);
   if(!off&&!(property==='border-left'&&value.trim()===divider))bad.push(`${property}: ${value}`);
  }
  if(property==='border-width'){
   const widths=value.trim().split(/\s+/).map(parseFloat);
   if(widths.length===4&&widths[3]>widths[1])bad.push(`left-heavy border-width: ${value}`);
  }
  if(property==='box-shadow')for(const shadow of value.split(/,(?![^()]*\))/)){
   if(!/\binset\b/.test(shadow))continue;
   const offsets=shadow.replace(/(?:var|rgba?|hsla?)\([^)]*\)|#[\da-f]+/gi,'').match(/[-+]?\d*\.?\d+(?:px|rem|em)?/g)?.map(parseFloat)??[];
   if(offsets[0]>0&&offsets[1]===0&&shadow.trim()!==divider)bad.push(`left inset shadow: ${shadow.trim()}`);
  }
 }
 return bad;
}
test('accent guard distinguishes left stripes from backgrounds and complete outlines',()=>{
 for(const css of ['border-left: 3px solid var(--amber);','border-inline-start: 2px solid red;','border-width: 0 0 0 4px;','box-shadow: inset 3px 0 var(--amber);','box-shadow: inset 0 0 0 1px var(--rule), inset 3px 0 0 orange;'])assert.notDeepEqual(violations(css),[]);
 assert.deepEqual(violations('background: var(--side); box-shadow: inset 0 0 0 1px var(--rule);'),[]);
 assert.deepEqual(violations('border-left: 1px solid var(--rule);','1px solid var(--rule)'),[]);
 assert.notDeepEqual(violations('border-left: 3px solid orange;','1px solid var(--rule)'),[]);
 assert.deepEqual(violations('box-shadow: inset 3px 0 0 var(--amber);','inset 3px 0 0 var(--amber)'),[]);
 assert.notDeepEqual(violations('box-shadow: inset 4px 0 0 var(--amber);','inset 3px 0 0 var(--amber)'),[]);
});
test('all site styles omit decorative left borders and directional inset stripes',async()=>{
 const root=new URL('../public/',import.meta.url),bad=[];
 const files=await readdir(root,{recursive:true});
 for(const file of files.filter(f=>/\.(css|html)$/.test(f))){
  const text=(await readFile(new URL(file,root),'utf8')).replace(/\/\*[\s\S]*?\*\//g,c=>c.replace(/[^\n]/g,' '));
  const styles=file.endsWith('.css')?[text]:[...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m=>m[1]);
  for(const css of styles)for(const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
   const selector=match[1].trim();
   for(const problem of violations(match[2],dividers.get(`${file}:${selector}`)))bad.push(`${file}:${css.slice(0,match.index).split('\n').length} ${selector}: ${problem}`);
  }
  if(file.endsWith('.html'))for(const match of text.matchAll(/\bstyle=["']([^"']*)["']/gi))for(const problem of violations(match[1]))bad.push(`${file} inline: ${problem}`);
 }
 assert.deepEqual(bad,[]);
});
