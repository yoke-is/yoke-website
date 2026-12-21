import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../public/',import.meta.url));
async function pages(dir){
  const files=[];
  for(const item of await readdir(dir,{withFileTypes:true})){
    if(item.name==='vendor')continue;
    const path=join(dir,item.name);
    if(item.isDirectory())files.push(...await pages(path));
    else if(item.name.endsWith('.html'))files.push(path);
  }
  return files;
}

test('public prose and accessible labels call the product swarms',async()=>{
  const failures=[];
  for(const path of await pages(root)){
    const html=await readFile(path,'utf8');
    // Commands and executable/file names remain accurate technical references.
    const copy=html.replace(/<(code|pre|script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<!--[\s\S]*?-->/g,'');
    const text=copy.replace(/<[^>]+>/g,' ');
    if(/\bkitchens?\b/i.test(text))failures.push(path.replace(root,''));
    for(const match of copy.matchAll(/\b(?:title|alt|aria-label|content)\s*=\s*["']([^"']*)["']/gi)){
      if(/\bkitchens?\b/i.test(match[1]))failures.push(path.replace(root,'')+': '+match[1]);
    }
  }
  assert.deepEqual(failures,[],'reader-visible engine terminology remains');
});

test('shared release visual captions use swarm terminology',async()=>{
  const dir=join(root,'release-visuals');
  for(const file of await readdir(dir)){
    if(!file.endsWith('.json'))continue;
    const data=JSON.parse(await readFile(join(dir,file),'utf8'));
    for(const section of data.sections??[])for(const bullet of section.bullets??[]){
      assert.doesNotMatch(bullet.text,/\bkitchens?\b/i,file);
    }
  }
});
