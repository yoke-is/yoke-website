import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSectionLinks } from '../public/feature-links.mjs';
import { installVoiceChapters } from '../public/voice-chapters.mjs';

class Element {
  constructor(text = '') { this.textContent = text; this.children = []; this.attrs = {}; this.dataset = {}; this.events = {}; this.matches = {}; this.childNodes = []; }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(key, value) { this.attrs[key] = value; }
  getAttribute(key) { return this.attrs[key] ?? null; }
  querySelector(key) { return this.matches[key] ?? this.children.find((node) => key === `.${node.className}`) ?? null; }
  closest() { return this.section ?? null; }
  addEventListener(key, fn) { this.events[key] = fn; }
  click() { return this.events.click?.(); }
}
const documentFor = () => ({ head: new Element(), createElement: () => new Element(), createElementNS: () => new Element() });

test('heading installation uses section ids, supports standalone headings, and is idempotent', async () => {
  const doc = documentFor();
  const section = new Element(); section.id = 'voice'; section.setAttribute('aria-labelledby', 'f-voice');
  const heading = new Element('Talk to your swarm'); heading.id = 'f-voice'; heading.section = section;
  const built = new Element('Built on'); built.id = 'f-built';
  const anonymous = new Element('Another feature'); anonymous.id = ''; anonymous.section = new Element(); anonymous.section.id = 'another';
  doc.querySelectorAll = () => [heading, built, anonymous];
  const copied = [];
  const install = () => installSectionLinks(doc, { href: 'https://yoke.is/features?campaign=1' }, { writeText: async (text) => copied.push(text) });
  install(); install();
  for (const h of [heading, built]) {
    assert.equal(h.children.filter((n) => n.className === 'section-copy').length, 1);
    assert.equal(h.getAttribute('aria-labelledby'), `${h.id}-label`);
    await h.querySelector('.section-copy').click();
  }
  assert.equal(section.getAttribute('aria-labelledby'), 'f-voice-label');
  assert.equal(anonymous.getAttribute('aria-labelledby'), 'another-label');
  assert.deepEqual(copied, ['https://yoke.is/features#voice', 'https://yoke.is/features#f-built']);
});

test('voice install connects chapters, observes direct composer changes, and installs once', () => {
  const doc = documentFor();
  const section = new Element(); const host = new Element(); const voice = new Element(); const modes = new Element(); const figure = new Element();
  let mode = 'speak';
  doc.getElementById = () => section;
  section.matches = { '.demo-host': host, figure };
  host.shadowRoot = { querySelector: () => voice };
  voice.querySelector = (key) => key === '.vc-modes' ? modes : key.includes('[aria-pressed=') ? { dataset: { mode } } : { click: () => { mode = /data-mode="([a-z]+)"/.exec(key)[1]; notify(); } };
  let notify; const previous = globalThis.MutationObserver;
  globalThis.MutationObserver = class { constructor(fn) { notify = fn; } observe(target) { assert.equal(target, modes); } };
  try {
    installVoiceChapters(doc);
    const nav = figure.children[0]; section.matches['.voice-chapters'] = nav;
    const caption = figure.children[1];
    assert.equal(nav.children[2].getAttribute('aria-pressed'), 'true');
    nav.children[0].click();
    assert.equal(mode, 'send'); assert.match(caption.textContent, /normal/);
    mode = 'ptt'; notify();
    assert.equal(nav.children[1].getAttribute('aria-pressed'), 'true');
    assert.equal(nav.children[0].getAttribute('aria-pressed'), 'false');
    assert.match(caption.textContent, /loud places/);
    installVoiceChapters(doc); assert.equal(figure.children.length, 2);
  } finally { globalThis.MutationObserver = previous; }
});

test('incomplete voice demo returns without adding styles or controls', () => {
  for (const section of [null, new Element()]) {
    const doc = documentFor(); doc.getElementById = () => section;
    installVoiceChapters(doc); assert.equal(doc.head.children.length, 0);
  }
});
