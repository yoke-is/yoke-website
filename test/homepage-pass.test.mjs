import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const home = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
test('homepage download links show Apple marks without platform footnotes', () => {
 assert.doesNotMatch(home, /macOS 13\+ on Apple silicon/);
 const links = [...home.matchAll(/<a\b[^>]*data-download-link[^>]*>([\s\S]*?)<\/a>/g)];
 assert.equal(links.length,3);
 for(const [,body] of links) assert.match(body, /class="apple-mark"/);
});
test('homepage loads its illustration styles', async () => {
 assert.match(home, /href="\/homepage-demos.css"/);
 assert.ok((await readFile(new URL('../public/homepage-demos.css', import.meta.url))).length > 0);
});
test('homepage shows app chat and shared canvas instead of invented controls', () => {
 assert.doesNotMatch(home, /Accept the recommendation|class="mock-tabs"/);
 assert.match(home, /class="msg them"/);
 assert.match(home, /class="canvas-panel"/);
 assert.match(home, /Send to agents/);
 assert.match(home, /class="canvas-cursor priya"/);
 assert.match(home, /class="canvas-cursor lena"/);
 assert.match(home, /class="freehand"/);
});
