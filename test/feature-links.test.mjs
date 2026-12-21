import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copySectionLink, sectionLink } from '../public/feature-links.mjs';

test('section links use the canonical path and section id without tracking queries', () => {
  assert.equal(sectionLink('https://yoke.is/features?utm_source=chat#old', 'voice'), 'https://yoke.is/features#voice');
  assert.equal(sectionLink('https://yoke.is/features/', 'board'), 'https://yoke.is/features#board');
});

test('copy confirms success only after the clipboard write succeeds', async () => {
  const status = { textContent: '' };
  let finish;
  let copied;
  const pending = copySectionLink('https://yoke.is/features?x=1', 'voice', {
    writeText: (text) => { copied = text; return new Promise((resolve) => { finish = resolve; }); },
  }, status);
  assert.equal(copied, 'https://yoke.is/features#voice');
  assert.equal(status.textContent, '');
  finish();
  await pending;
  assert.equal(status.textContent, 'Link copied');
});

test('clipboard refusal offers the actual link without claiming it was copied', async () => {
  const status = { textContent: '' };
  await copySectionLink('https://yoke.is/features', 'voice', { writeText: async () => { throw Error('denied'); } }, status);
  assert.equal(status.textContent, 'Copy this link: https://yoke.is/features#voice');
});
