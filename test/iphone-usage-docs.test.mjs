import { FEATURES, forPostHog } from '../src/app-events.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = path => readFile(new URL(`../public/${path}`, import.meta.url), 'utf8');
const page = await read('docs/privacy.html');
const section = page.split('<h2 id="iphone-usage">')[1]?.split('<h2 ')[0] ?? '';
const level = name => section.split(`<div class="doc-level" data-level="${name}">`)[1]?.split('<div class="doc-level"')[0] ?? '';
const [plain, engineer] = ['novice builder', 'engineer'].map(level);

// Counting something new in the app starts with a word on the Worker's list, so a word new there needs its words here.
test('the privacy page names each feature the Worker takes from the iPhone app, or the app does not send it', () => {
 const said = {
  projects: 'Projects, Waiting and Settings', waiting: 'Projects, Waiting and Settings', settings: 'Projects, Waiting and Settings',
  paired: 'paired or unpaired a Mac', unpaired: 'paired or unpaired a Mac', signed_in: 'signed in or out', signed_out: 'signed in or out',
  stop_used: 'used Stop', message_sent: 'sent a message', voice_used: 'used voice',
 };
 const notSent = ['call', 'notification_opened'];
 assert.deepEqual(FEATURES.ios.filter(word => !Object.hasOwn(said, word)).sort(), notSent);
 for (const [word, words] of Object.entries(said)) assert.ok(FEATURES.ios.includes(word) && plain.includes(words) && engineer.includes(`<code>${word}</code>`), word);
 for (const word of notSent) assert.ok(!engineer.includes(`<code>${word}</code>`), word);
});

test('the Worker takes every event the page says the iPhone app sends', () => {
 const at = '2026-12-29T12:00:00Z';
 const events = [
  { event: 'app_installed', at }, { event: 'app_first_counted', at, why: 'updated' }, { event: 'app_first_counted', at, why: 'reset' },
  { event: 'app_launched', at }, { event: 'app_day', at, paired: true, signed_in: false }, { event: 'app_day', at },
  { event: 'app_feature_used', at, feature: 'message_sent', count: 3 },
 ];
 const batch = { v: 1, source: 'ios', id: '5f0c1b7e-3a52-4c1d-9e0b-2d6f8a714c90', app: '0.1.0', os: '26', chip: 'arm64', events };
 assert.equal(forPostHog(batch, Date.parse(at))?.length, events.length);
 const named = [...engineer.matchAll(/<code>(app_[a-z_]+)<\/code>/g)].map(([, name]) => name);
 assert.deepEqual([...new Set(named)].sort(), [...new Set(events.map(e => e.event))].sort());
 for (const words of ['<code>why: updated</code>', '<code>why: reset</code>', '<code>source: ios</code>', '<code>paired</code> and <code>signed_in</code>, each left out']) assert.ok(engineer.includes(words), words);
});

test('the privacy page says how sharing from the iPhone starts, stops and what stays', async () => {
 for (const words of [
  "It's on unless you turn it off", 'Before anything is counted, Yoke shows you a note', '<strong>Turn off</strong> beside <strong>OK</strong>',
  'nothing is sent until the whole note has been on your screen for 10 minutes', 'Settings → Anonymous usage', 'It never sends what you write or say',
  "PostHog doesn't get your network address", 'It sends nothing in the background', 'stops your Mac, not these counts', '<strong>Show what was sent</strong>', "can't be called back",
 ]) assert.ok(plain.includes(words), words);
 for (const words of ['<code>yoke.is/ph/app</code>', 'only a salted hash of your address', '<code>usage-sent.jsonl</code>', 'dropped after 7 days', "A backup made in between doesn't have that off"]) assert.ok(engineer.includes(words), words);
 for (const file of ['docs/privacy.md', 'llms-full.txt']) assert.match(await read(file), /Anonymous usage in Yoke for iPhone/, file);
});
