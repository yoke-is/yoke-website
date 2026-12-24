import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromePath } from './browser.mjs';
import { shootSection as shoot, nothingToCompare } from '../tools/shoot-section.mjs';

// A PNG's width and height sit in its IHDR chunk, bytes 16-23.
const size = async (file) => { const b = await readFile(file); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; };
const names = (out, files) => files.map((f) => f.slice(out.length + 1));

// A page of known sizes that no git ref has. It is served from here, never written into public/:
// other tests list that folder while this one runs.
const FIXTURE = 'shoot-section-fixture';
const LEVELLED = `<!doctype html><style>
  body { margin: 0; } h2 { margin: 0; height: 40px; } p { margin: 0; height: 200px; }
  .doc-level { display: none; }
  html[data-doclevel="novice"] .doc-level[data-level="novice"], html[data-doclevel="engineer"] .doc-level[data-level="engineer"] { display: block; }
</style><article>
  <h2 id="one">One</h2><p></p><div class="doc-level" data-level="novice"><p></p></div>
  <h2 id="two">Two</h2><div class="doc-level" data-level="engineer" id="deep"><p></p></div><p></p>
</article><footer style="height: 500px"></footer>`;

const shootSection = (options) => shoot({ ...options, handler: (req) => new URL(req.url).pathname === `/${FIXTURE}`
  ? new Response(LEVELLED, { headers: { 'Content-Type': 'text/html' } }) : new Response(null, { status: 404 }) });

async function withOut(run) {
  const out = await mkdtemp(join(tmpdir(), 'shoot-section-'));
  try { await run(out); } finally { await rm(out, { recursive: true, force: true }); }
}

test('shoot-section clips a heading to the next one of its rank, per reader level', { skip: !chromePath, timeout: 120000 }, async () => {
  await withOut(async (out) => {
    const files = await shootSection({ page: FIXTURE, selector: '#one', out, width: 600 });
    assert.deepEqual(names(out, files), ['novice.png', 'builder.png', 'engineer.png']);
    // Heading 40 + paragraph 200, plus the novice-only paragraph at that level.
    assert.deepEqual(await Promise.all(files.map(size)), [{ width: 600, height: 440 }, { width: 600, height: 240 }, { width: 600, height: 240 }]);
    // The last heading's section ends with its article, not the page.
    const [, , last] = await shootSection({ page: FIXTURE, selector: '#two', out, width: 600 });
    assert.deepEqual(await size(last), { width: 600, height: 440 });
  });
});

test('shoot-section skips levels where the section is hidden, and keeps its shots when the base lacks the page', { skip: !chromePath, timeout: 120000 }, async () => {
  await withOut(async (out) => {
    assert.deepEqual(names(out, await shootSection({ page: FIXTURE, selector: '#deep', out, width: 600 })), ['engineer.png']);
    assert.deepEqual(names(out, await shootSection({ page: FIXTURE, selector: '#one', out, width: 600, base: 'HEAD' })), ['novice.png', 'builder.png', 'engineer.png']);
  });
});

test('shoot-section shoots a base ref, and a page with no levels once', { skip: !chromePath, timeout: 120000 }, async () => {
  const out = await mkdtemp(join(tmpdir(), 'shoot-section-'));
  try {
    assert.deepEqual(names(out, await shootSection({ page: '', selector: 'h1', out, width: 800, base: 'HEAD' })), ['page.png', 'base-page.png']);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('shoot-section says what went wrong: no such section, page or ref, or a bad width', { skip: !chromePath, timeout: 120000 }, async () => {
  await withOut(async (out) => {
    await assert.rejects(shootSection({ page: FIXTURE, selector: '#no-such-section', out }), /#no-such-section \(novice\): no element matches it/);
    await assert.rejects(shootSection({ page: 'no-such-page', selector: 'h1', out }), /no-such-page: the page answered 404/);
    await assert.rejects(shootSection({ page: FIXTURE, selector: 'h2', out, base: 'no-such-ref' }), /--base no-such-ref: /);
    await assert.rejects(shootSection({ page: FIXTURE, selector: 'h2', out, width: NaN }), /--width must be a whole number/);
  });
});

test('at a base ref, only a missing page or section is skipped; other failures still fail', () => {
  assert.equal(nothingToCompare('docs #new (novice): no element matches it\ndocs #new (builder): no element matches it'), true);
  assert.equal(nothingToCompare('docs/new: the page answered 404'), true);
  assert.equal(nothingToCompare("docs: the page didn't finish loading in 10 s"), false);
  assert.equal(nothingToCompare('docs #a (novice): no element matches it\ndocs #a (builder): the section has no height'), false);
  assert.equal(nothingToCompare("Cannot find module '/tmp/x/test/browser.mjs'"), false);
});
