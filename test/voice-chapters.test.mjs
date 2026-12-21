import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOICE_CHAPTERS, selectVoiceChapter } from '../public/voice-chapters.mjs';

test('voice chapters explain the three actual app modes', () => {
  assert.deepEqual(VOICE_CHAPTERS.map(({ mode, title }) => [mode, title]), [['send', 'Type'], ['ptt', 'Push to talk'], ['speak', 'Speak']]);
  assert.match(VOICE_CHAPTERS[0].detail, /normal/);
  assert.match(VOICE_CHAPTERS[1].detail, /loud places/);
  assert.match(VOICE_CHAPTERS[2].detail, /just you/);
});

test('each chapter activates the existing composer control', () => {
  for (const { mode } of VOICE_CHAPTERS) {
    let clicks = 0;
    const voice = { querySelector: (selector) => {
      assert.equal(selector, `.vc-modes button[data-mode="${mode}"]`);
      return { click: () => clicks++ };
    } };
    assert.equal(selectVoiceChapter(mode, voice), true);
    assert.equal(clicks, 1);
  }
  assert.equal(selectVoiceChapter('send', { querySelector: () => null }), false);
});
