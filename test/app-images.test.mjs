import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from '../src/worker.js';
import { IMAGE_FILES } from '../src/app-images.js';

const request = (path='chat.png', method='GET') => new Request('https://yoke.is/app-images/'+path, {method,headers:{cookie:'private=session',authorization:'Bearer private'}});
const env = {ASSETS:{fetch:async()=>new Response('missing',{status:404})}};

test('serves the current generated image without forwarding visitor headers or query parameters', async t=>{
  let call;
  t.mock.method(globalThis,'fetch',async (url,options)=>{call={url,options};return new Response(new Uint8Array([137,80,78,71]),{headers:{'content-type':'image/png','set-cookie':'bad=1'}})});
  const response=await worker.fetch(request('chat.png?ignored=secret'),env,{});
  assert.equal(response.status,200);
  assert.equal(call.url,'https://raw.githubusercontent.com/yoke-is/yoke/app-screenshots/chat.png');
  assert.equal(call.options.headers,undefined);
  assert.equal(response.headers.get('set-cookie'),null);
  assert.match(response.headers.get('cache-control'),/max-age=300/);
  assert.equal(response.headers.get('content-type'),'image/png');
});

test('rejects unknown paths and methods before fetching, and does not cache upstream failures',async t=>{
  let count=0;
  t.mock.method(globalThis,'fetch',async()=>{count++;return new Response('missing',{status:404})});
  for(const path of ['not-an-image.txt','demo-UPPER.png','demo-a%2Fb.png','chat.png/extra','demo-unknown.png','chat.svg','foo.png']) assert.equal((await worker.fetch(request(path),env,{})).status,404);
  assert.equal(count,0);
  assert.equal((await worker.fetch(request('chat.png','POST'),env,{})).status,405);
  const failed=await worker.fetch(request(),env,{});
  assert.equal(failed.status,404);
  assert.equal(failed.headers.get('cache-control'),'public, max-age=60');
});

test('rejects upstream HTML and returns an empty HEAD body',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('html',{headers:{'content-type':'text/html'}}));
  assert.equal((await worker.fetch(request(),env,{})).status,503);
  globalThis.fetch.mock.mockImplementation(async()=>new Response('png',{headers:{'content-type':'image/png'}}));
  const response=await worker.fetch(request('board.png','HEAD'),env,{});
  assert.equal(response.status,200);
  assert.equal(await response.text(),'');
});


test('every gallery image is explicitly allowed and uses the Worker route',async()=>{
  const html=await readFile(new URL('../public/app-tour.html',import.meta.url),'utf8');
  const files=[...html.matchAll(/src="\/app-images\/([^" ]+)"/g)].map(m=>m[1]);
  assert.equal(files.length,16);
  for(const file of files) assert.ok(IMAGE_FILES.has(file),file);
  const config=await readFile(new URL('../wrangler.toml',import.meta.url),'utf8');
  assert.match(config,/run_worker_first = \[[^\]]*"\/app-images\/\*"/);
});

test('network errors, including rejected redirects, return an uncached outage',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw new TypeError('redirect rejected')});
  const response=await worker.fetch(request(),env,{});
  assert.equal(response.status,503);
  assert.equal(response.headers.get('cache-control'),'no-store');
});


test('uses supported manual redirect handling and never follows an upstream redirect',async t=>{
  let options, calls=0;
  t.mock.method(globalThis,'fetch',async(_url,init)=>{
    calls++;options=init;
    return new Response('redirect',{status:302,headers:{location:'https://other.example/private','content-type':'image/png'}});
  });
  const response=await worker.fetch(request(),env,{});
  assert.equal(options.redirect,'manual');
  assert.equal(calls,1);
  assert.equal(response.status,503);
  assert.equal(response.headers.get('location'),null);
  assert.equal(response.headers.get('cache-control'),'no-store');
});
