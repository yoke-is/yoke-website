import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';

// Public docs describe compatibility without requiring the whole room to upgrade together.
test('docs omit coordinated room-upgrade nags',async()=>{
  const root=new URL('../public/',import.meta.url);
  const files=['docs.html',...(await readdir(new URL('docs/',root))).filter(name=>name.endsWith('.html')).map(name=>'docs/'+name)];
  for(const file of files){
    const html=await readFile(new URL(file,root),'utf8');
    const copy=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
    assert.equal(/\beveryone\s+in\s+(?:a\s+shared|the)\s+room\s+(?:has\s+to|must|needs?\s+to)\s+(?:update|upgrade)\b/i.test(copy),false,file+' contains a coordinated upgrade instruction');
  }
});
