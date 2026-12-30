import { EVENTS, FEATURES, forPostHog } from '../src/app-events.js';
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
 for (const [word, words] of Object.entries(said)) assert.ok(FEATURES.ios.includes(word) && plain.includes(words), word);
 const listed = engineer.split('The features: ')[1].split('.')[0];
 assert.deepEqual([...listed.matchAll(/<code>([a-z_]+)<\/code>/g)].map(([, word]) => word).sort(), Object.keys(said).sort());
});

test('the Worker takes every event the page says the iPhone app sends', () => {
 // A new event or field fails here until the page has it. Not sent: app_updated, app_problem, and app_day's other fields.
 assert.deepEqual(Object.fromEntries(Object.entries(EVENTS.ios).map(([event, fields]) => [event, Object.keys(fields)])), {
  app_installed: [], app_first_counted: ['why'], app_launched: [], app_updated: ['from'],
  app_day: ['hours', 'projects', 'agents', 'people', 'agent_kinds', 'signed_in', 'voice', 'ai', 'paired'],
  app_feature_used: ['feature', 'count'], app_problem: ['kind'],
 });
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
  "PostHog doesn't get your network address", 'It sends nothing in the background', 'stops what Yoke runs on your Mac, not these counts', '<strong>Show what was sent</strong>', "can't be called back",
  'your Yoke version, your main iOS version', 'Turning sharing off deletes anything not sent yet', "your choice wasn't kept: press <strong>Turn off</strong> again", 'If you turned sharing off after the backup was made, turn it off again', 'can still show about when you opened Yoke',
 ]) assert.ok(plain.includes(words), words);
 for (const words of ['<code>yoke.is/ph/app</code>', 'only a salted hash of your address', '<code>usage-sent.jsonl</code>', 'dropped after 7 days', 'the Keychain keeps the off', 'the app drops a refused batch', "A batch that couldn't be delivered stays on the phone and is tried again later", 'the off lasts until the app closes', 'A backup made before you turned sharing off, or while only the Keychain had the off, still says on']) assert.ok(engineer.includes(words), words);
 for (const file of ['docs/privacy.md', 'llms-full.txt']) assert.match(await read(file), /Anonymous usage in Yoke for iPhone/, file);
});
