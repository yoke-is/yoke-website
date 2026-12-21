import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stats,renderPage} from '../src/changelog.js';
const now=Date.parse('2026-12-13T12:00:00Z');
const entry=days=>({sha:'a'.repeat(40),slug:'change-'+days,shippedAt:new Date(now-days*86400000).toISOString(),title:'Improved rooms',summary:'Room state stays in sync.',bullets:[],changeType:'feature',categories:['teams']});

test('velocity counts rolling day/week/month/year windows and excludes future dates',()=>{
 const entries=[.5,3,20,200,400,-1].map(entry);
 for(const [period,count] of [['day',1],['week',2],['month',3],['year',4]])assert.equal(stats(entries,now,period).feature,count,period);
 assert.equal(stats(entries,now,'day').total,6,'total changes stays all-time');
 assert.throws(()=>stats(entries,now,'decade'),/Unknown statistics period/);
 for(const [period,days] of [['day',1],['week',7],['month',30],['year',365]]){
  assert.equal(stats([entry(days)],now,period).feature,1,'inclusive boundary');
  assert.equal(stats([entry(days+1/86400)],now,period).feature,0,'outside boundary');
 }
 assert.equal(stats([entry(-1/86400)],now,'day').feature,0,'even a slightly future date is not past');
 const html=renderPage(entries,[],now);
 assert.match(html,/Features shipped in the past day/);
 assert.match(html,/data-counts="[^\"]*&quot;day&quot;/);
});

function fixture(reduced=false){
 const listeners={},mediaListeners={},timers=new Map();let serial=0;
 const element=(dataset={})=>({dataset,hidden:true,disabled:false,textContent:'',attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){this.events[k]=fn}});
 const period=element(),pause=element(),controls=element();
 controls.querySelector=s=>s==='[data-stat-period]'?period:pause;
 const boxes=['feature','enhancement','bug_fix'].map((type,index)=>{
  const box=element({onlyType:type,periodLabel:['Features shipped','Enhancements shipped','Bugs fixed'][index],counts:JSON.stringify({day:index+1,week:index+10,month:index+20,year:index+1234})});
  box.label=element();box.number=element();box.querySelector=s=>s==='.cl-stat-label'?box.label:box.number;return box;
 });
 const document={hidden:false,querySelector:s=>s==='.cl-period-controls'?controls:null,querySelectorAll:()=>boxes,addEventListener:(k,fn)=>listeners[k]=fn};
 const media={matches:reduced,addEventListener:(k,fn)=>mediaListeners[k]=fn};
 vm.runInNewContext(readFileSync(new URL('../public/changelog.js',import.meta.url),'utf8'),{document,matchMedia:()=>media,setInterval:(fn,delay)=>{assert.ok(delay>=8000,'slow cycle');timers.set(++serial,fn);return serial},clearInterval:id=>timers.delete(id)});
 return {boxes,controls,period,pause,timers,document,media,listeners,mediaListeners,tick(){assert.equal(timers.size,1);[...timers.values()][0]()}};
}

test('cycles day/week/month/year, wraps, and manual pause/next preserve accurate labels',()=>{
 const f=fixture();assert.equal(f.controls.hidden,false);
 assert.equal(f.period.textContent,'Past day');assert.equal(f.boxes[0].number.textContent,'1');
 for(const [label,count] of [['Past week','10'],['Past month','20'],['Past year','1,234'],['Past day','1']]){
  f.tick();assert.equal(f.period.textContent,label);assert.equal(f.boxes[0].number.textContent,count);
  assert.ok(f.boxes[0].label.textContent.endsWith(label.toLowerCase()));
 }
 f.pause.events.click();assert.equal(f.timers.size,0);assert.equal(f.pause.attrs['aria-pressed'],'true');
 f.period.events.click();assert.equal(f.period.textContent,'Past week');assert.equal(f.timers.size,0);
 f.pause.events.click();assert.equal(f.timers.size,1);
 f.document.hidden=true;f.listeners.visibilitychange();assert.equal(f.timers.size,0);
 f.document.hidden=false;f.listeners.visibilitychange();assert.equal(f.timers.size,1);
});

test('reduced motion starts paused, supports manual periods, and does not lose a user pause',()=>{
 const f=fixture(true);assert.equal(f.timers.size,0);assert.equal(f.pause.disabled,true);
 f.period.events.click();assert.equal(f.period.textContent,'Past week');
 f.media.matches=false;f.mediaListeners.change();assert.equal(f.timers.size,1);
 f.pause.events.click();assert.equal(f.timers.size,0);
 f.media.matches=true;f.mediaListeners.change();f.media.matches=false;f.mediaListeners.change();assert.equal(f.timers.size,0);
});
