import { EVENTS, FEATURES } from '../src/app-events.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = file => readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');
test('v0.1.17 chat features are documented on the Chat page at every level', async () => {
 const page = (await read('docs/chat-and-board.html')).split('<h2 id="chat">')[1] ?? '';
 assert.match(page, /Added in v0\.1\.17:/);
 for (const level of ['novice', 'builder', 'engineer']) {
  const body = page.split(`<div class="doc-level" data-level="${level}">`)[1]?.split('<div class="doc-level"')[0] ?? '';
  // Since v0.1.23, Speak reads each new reply: the top bar's Read aloud switch is gone.
  for (const word of ['Listen', 'Speak', 'Reply in thread', 'Sketch']) assert.ok(body.includes(`<strong>${word}</strong>`), `${level} tier lacks ${word}`);
 }
});
test('published docs identify the current release and retire preparation labels', async () => {
 const overview = await read('docs.html');
 assert.match(overview, /These docs cover the current release, v0\.1\.60\. Rooms v2 rejects older versions\./);
 for (const file of ['docs.html','features.html','docs/agents.html','docs/chat-and-board.html','docs/install.html','docs/privacy.html','docs/projects.html','docs/voice.html']) {
  assert.doesNotMatch(await read(file), /Coming in v0\.1\.1[2-7]|Coming in the next release|v0\.1\.1[2-7], which is being prepared|latest published release is v0\.1\.1[1-6]/i, file);
 }
});

test('v0.1.23 guidance covers Mac invites, profiles and messages to connected sessions', async () => {
 const features = await read('features.html');
 const featureCopy = id => {
  const match = features.match(new RegExp(String.raw`<h([23]) id="${id}">.*?</h\1>\s*<p>(.*?)</p>`, 's'));
  assert.ok(match, `${id} is missing its feature copy`);
  return match[2];
 };
 const invite = featureCopy('f-email-invite');
 assert.match(invite, /Yoke emails the invite for you\. If it can’t, it says so, and <strong>Copy invite link<\/strong> makes a new link to send yourself/);
 assert.match(invite, /New single-use invites need Yoke v0\.1\.23 for Mac or later/);
 assert.match(featureCopy('f-rooms'), /Edit profile/);
 assert.match(featureCopy('f-agents'), /send and receive project messages/);
 const agentDocs = await read('docs/agents.html');
 assert.match(agentDocs, /bundled <code>yoke-session<\/code> helper/);
 for (const file of ['docs/agents.html', 'docs/agents.md', 'llms-full.txt']) {
  assert.doesNotMatch(await read(file), /It can['’]t get messages yet|It can only send for now/, file);
 }
});

test('an invite Yoke can’t email offers a link to copy, and no page says a mail app opens', async () => {
 for (const file of ['features.html', 'features.md', 'docs/multiplayer.html', 'docs/multiplayer.md', 'docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) {
  const text = await read(file);
  assert.match(text, /Copy invite link/, file);
  assert.doesNotMatch(text, /(in|into) (your|the Owner’s) (own )?mail app|own mail app opens|Mail opened/, file);
 }
});

test('the docs name no sharing controls the app has removed', async () => {
 for (const file of ['docs/multiplayer.html', 'docs/privacy.html', 'llms-full.txt']) {
  assert.doesNotMatch(await read(file), /Check for guests|Close room|(Turn|Switch) on .{0,20}Hold guest messages|(?<!then called )Your rooms|same organization as they are/, file);
 }
});

test('release guidance does not advertise queued shared size pills', async () => {
 assert.doesNotMatch(await read('features.html'), /pills keep their priority and size beside the id/);
});

test('0.1.13 docs describe Memory credits and the shared task pill as shipped', async () => {
 const chat = await read('docs/chat-and-board.html');
 assert.match(chat, /\[status\] \[id\] \[priority\] \[size\]/);
 assert.doesNotMatch(chat, /Memory charging is not active|with your own Sparkle key/);
 assert.doesNotMatch(await read('docs/privacy.html'), /Sparkle<\/a> with your own key/);
 const agents = await read('docs/agents.html');
 assert.doesNotMatch(agents, /notes that schedules may still run/);
 for (const shipped of [/Emergency stop/, /schedules stay silent/, /desktop login session/, /records the message, its destination and the attempt/]) assert.match(agents, shipped);
 assert.match(chat, /Legacy Sparkle key/);
 const privacy = await read('docs/privacy.html');
 assert.doesNotMatch(privacy, /only for rooms|only to host a room|sign-in, only if you use|Clerk sign-in if you use rooms(?! or credits)/);
 assert.match(privacy, /lasts two minutes and is held only in memory/);
 assert.match(privacy, /sign-in for rooms and for credits, which Memory uses/);
 assert.match(privacy, /Your Yoke sign-in, when you use rooms or credits/);
 assert.match(privacy, /Clerk sign-in if you use rooms or credits/);
 for (const file of ['docs.html','docs/chat-and-board.html','docs/privacy.html','docs/install.html','docs/projects.html']) {
  assert.doesNotMatch(await read(file), /add a Sparkle (API )?key|your Sparkle key are|with your own (Sparkle )?key|with the same key/, file);
 }
});

test('privacy says, at every reading level, what a secret link to your logs sends and keeps', async () => {
 const privacy = await read('docs/privacy.html');
 const section = (id, level) => privacy.split(`<h2 id="${id}">`)[1].split('<h2 ')[0].split(`<div class="doc-level" data-level="${level}">`)[1].split('<div class="doc-level"')[0];
 const plain = section('network', 'novice builder'), engineer = section('network', 'engineer');
 for (const body of [plain, engineer]) {
  for (const fact of [/<strong>Make a secret link<\/strong>/, /Copying sends nothing/, /<code>\[hidden\]<\/code>/, /Anyone with the link can read it for 7 days/, /<strong>Delete link<\/strong>/, /Signing out or deleting your Yoke account doesn't delete/, /keeps which (Yoke )?account made the link/]) assert.match(body, fact);
 }
 for (const fact of [/your Yoke version, your macOS version, your Mac's type of chip and the log/, /You need to be signed in/, /doesn't show that to people who open the link/, /deleted when the link is deleted, or about 15 minutes after it expires/, /keeps its history for up to 30 days/, /the record of your account wouldn't/, /its server handles the readable text/, /exactly the text the dialog shows/, /stores the text encrypted/, /on the Mac that made it/, /The log would still need the link to open/, /The recent log also goes with a report or a ticket Help wrote, unless you leave diagnostics out \(<a href="#support">what the log can hold there<\/a>\)/, /While you're signed in, a check about every 30 seconds for messages from Yoke's support team, to yoke\.is, carrying your sign-in, and the messages you write to that team in the app/, /Whoever runs yoke\.is can remove a link/]) assert.match(plain, fact);
 for (const fact of [/which starts with your Yoke version, macOS version and chip architecture, with your access token/, /at most 64 KiB/, /<code>yoke\.is\/api\/support\/messages<\/code> about every 30 seconds while you're signed in, to check for messages from Yoke's support team \(your access token and the number of the last message fetched\)/, /stores neither the token nor the key/, /An expired link stops working at once, and a job that runs every 15 minutes deletes its row/, /deletes the row at once/, /deleted with its delete token alone, without its link, at <code>yoke\.is\/api\/log-uploads<\/code>: yoke\.is then keeps a SHA-256 hash of that token for 7 days, without your account/, /its Clerk issuer and user id/, /handle the plain text when the link is made and each time it's opened/, /10 live links and so whoever runs yoke\.is can remove links, and stores no IP address/, /keeps its history for up to 30 days/, /issuer and user id aren't encrypted/, /<code>yoke\.is\/api\/logs<\/code>/, /Clerk sign-in if you use rooms or credits, .* in Help or make a secret link to your logs/]) assert.match(engineer, fact);
 // The page opens with what the server can read, so it names these logs too.
 for (const page of ['docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) assert.match(await read(page), /handles the text of a log you share with a secret link, when you make the link and each time it's opened/, page);
 // Both forms that send a ticket send the recent log as well, so a link is never called the only way it leaves.
 assert.match(engineer, /<code>yoke\.is\/api\/tickets<\/code> when you send a problem report or file a ticket from Help/);
 assert.match(section('support', 'novice builder'), /untick <strong>Include diagnostics<\/strong>, or <strong>Attach diagnostics<\/strong> on the ticket Help wrote/);
 assert.doesNotMatch(plain, /recent log, to yoke\.is, only/);
 // Making a link takes a sign-in and sends the access token to the site, so no level can say otherwise.
 assert.match(section('local', 'novice'), /in Help, and to make a secret link to your logs/);
 assert.match(section('local', 'builder'), /in Help, and to make a secret link to your logs/);
 assert.match(section('local', 'engineer'), /<code>log-links\.json<\/code>.*<code>log-links\.jsonl<\/code> \(each one made or deleted, never the link or its token\)/s);
 assert.match(plain, /when you use rooms or credits, .* in Help, or make a secret link to your logs/);
 assert.match(section('sign-in', 'builder'), /in Help, or makes a secret link to their logs/);
 assert.match(section('sign-in', 'novice'), /and to make a secret link to your logs/);
 assert.match(section('sign-in', 'engineer'), /only to a relay it trusts, to Clerk to read your profile, and to yoke\.is, for example when you .* in Help, to make a secret link to your logs, or to check for messages from Yoke's support team/);
});

test("privacy says, at every reading level, that Help's Create ticket sends your sign-in", async () => {
 const privacy = await read('docs/privacy.html');
 const section = (id, level) => privacy.split(`<h2 id="${id}">`)[1].split('<h2 ')[0].split(`<div class="doc-level" data-level="${level}">`)[1].split('<div class="doc-level"')[0];
 const has = (id, level, ...facts) => { for (const fact of facts) assert.match(section(id, level), fact, `${id}, ${level}`); };
 const named = /(write|writes) to Yoke with <strong>Create ticket<\/strong> or <strong>Send DM<\/strong> in Help/;
 for (const [id, level] of [['local', 'novice'], ['local', 'builder'], ['sign-in', 'novice'], ['sign-in', 'builder'], ['sign-in', 'engineer'], ['network', 'novice builder'], ['network', 'engineer']]) has(id, level, named);
 has('local', 'engineer', /<code>support-tickets\.json<\/code>/);
 has('network', 'novice builder', /in Help, to Yoke's support team at yoke\.is: your Yoke sign-in, your message and your Yoke version, and later your answers/);
 has('network', 'engineer', /with your access token, when you press <strong>Create ticket<\/strong> there, <code>yoke\.is\/api\/tickets\/thread<\/code>/, /<code>yoke\.is\/api\/support\/messages<\/code> about every 30 seconds while you're signed in/, /the same address when you write to that team \(your access token and the message; yoke\.is has the relay read your name and verified email addresses from Clerk, and keeps the name, not the addresses, with your Clerk issuer and user id\), <code>yoke\.is\/api\/support\/team<\/code>/);
 has('network', 'novice builder', /While you're signed in, a check about every 30 seconds for messages from Yoke's support team, to yoke\.is, carrying your sign-in, and the messages you write to that team/);
 has('support', 'novice builder', /it needs your Yoke sign-in and sends it to yoke\.is/, /with your message, a subject made from its first line, and your Yoke version\. It sends no diagnostics\. Nothing goes until you press/, /Until you close the ticket's panel, Yoke checks for answers about every 30 seconds/, /takes your email address from your Yoke account, and keeps the address and your account ID/, /use the ticket's private link and not your sign-in\. Picking someone from Yoke's support team in the message box's @ menu opens a direct conversation with them since v0\.1\.37, kept as <a href="#sign-in">messages with that team<\/a> are/);
 has('support', 'engineer', /<strong>Send report<\/strong> and <strong>File<\/strong> call/, /These two send no sign-in/, /calls the same address with your access token as a Bearer, and sends only <code>subject<\/code>/, /\(mode 0600\)\. Until you close the ticket's panel, the app reads it from <code>yoke\.is\/api\/tickets\/thread<\/code> about every 30 seconds/, /stores one of those addresses and your Clerk issuer and user id/);
 has('support', 'novice builder engineer', /deleted 90 days after the ticket is resolved, and the whole ticket a year after it's resolved\. Until it's resolved, all of it is kept/, /the link goes to your Yoke account's email address, and your account lists the ticket/);
 has('sign-in', 'engineer', /only to a relay it trusts, to Clerk to read your profile, and to yoke\.is, for example when you write to Yoke with <strong>Create ticket<\/strong> or <strong>Send DM<\/strong> in Help, to make a secret link to your logs, or to check for messages from Yoke's support team, which it does about every 30 seconds while you're signed in/);
 // The one-year rule is for direct messages: a ticket nobody resolved is kept.
 has('sign-in', 'novice builder engineer', /through <strong>Send DM<\/strong> in Help or by picking one of them after <strong>@<\/strong> in the message box, and can read them\. It keeps your name and account ID with the conversation, and the team member sees your name\. Each conversation is deleted after a year.*A ticket is kept differently: see <a href="#support">/s);
 for (const page of ['docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) assert.doesNotMatch(await read(page), /It sends no sign-in|only to a relay it trusts\.|your conversations with its support team/, page);
});

test('privacy names the check for support tickets in the Inbox, and the upload that carries a delete hash', async () => {
 const privacy = await read('docs/privacy.html');
 const section = (id, level) => privacy.split(`<h2 id="${id}">`)[1].split('<h2 ')[0].split(`<div class="doc-level" data-level="${level}">`)[1].split('<div class="doc-level"')[0];
 const plain = section('network', 'novice builder'), engineer = section('network', 'engineer');
 assert.match(plain, /show support tickets in the Inbox, a check about every 30 seconds while you're signed in, to yoke\.is, carrying only your sign-in\. For each ticket made from your account whose newest message is the support team's answer from the last 30 days, it gets back the subject, the start of that answer and the ticket's private link\. For someone on that team, it also gets the subject and the start of the latest message from the person who asked, for each ticket waiting for an answer/);
 assert.match(engineer, /<code>yoke\.is\/api\/support\/ticket-updates<\/code> about every 30 seconds while you're signed in, in versions that show support tickets in the Inbox \(only your access token; it returns the number, subject, page address, time and first 300 characters of the newest message on each ticket made from your account, if that message is the team's answer from the last 30 days, and, for a member of that team, of the latest message from the person who asked on each ticket waiting for an answer, at most 100 of each;/);
 assert.match(section('sign-in', 'engineer'), /as it does for news on support tickets in versions that show them in the Inbox/);
 assert.match(section('support', 'novice builder'), /make a separate check for those, with your sign-in/);
 assert.match(section('support', 'engineer'), /<code>yoke\.is\/api\/support\/ticket-updates<\/code> with your access token/);
 assert.match(engineer, /when you make a secret link to your logs \(<code>yoke\.is\/api\/log-uploads<\/code> in versions that make the delete token on your Mac\)/);
 assert.match(engineer, /when you delete one \(<code>yoke\.is\/api\/log-uploads<\/code> for an upload your Mac couldn't confirm\)/);
 assert.match(engineer, /the post also carries a SHA-256 hash of that token, which yoke\.is keeps with the link/);
 assert.match(engineer, /at most 64 KiB\. yoke\.is has the relay read your name and verified email addresses from Clerk, to refuse a banned account, and keeps neither/);
 // The copies agents read say the same.
 for (const page of ['docs/privacy.md', 'llms-full.txt']) for (const fact of [/api\/support\/ticket-updates` about every 30 seconds/, /api\/log-uploads` in versions that make the delete token/]) assert.match(await read(page), fact, page);
});

test('privacy says, at every reading level, what the relay keeps when you open a product with a link', async () => {
 const privacy = await read('docs/privacy.html');
 assert.match(privacy, /data-level="novice builder engineer">\s*<p>You also sign in to open a private product[^<]* keeps your account id and when you used the link until that person removes the link or takes the product down/);
 assert.match(privacy, /Only signed-in people in the project can open the address, unless [^.]* or give someone a secret link to it/);
});

test('0.1.14 docs describe the Memory key fallback and the new controls as shipped', async () => {
 const chat = await read('docs/chat-and-board.html');
 assert.doesNotMatch(chat, /Memory doesn't use it/);
 for (const shipped of [/Using your own Sparkle key instead of Yoke credits\./, /used when credits aren't available/, /Dismiss find/, /Undo dismissal/, /press <kbd>⌘K<\/kbd> or click <strong>Search<\/strong>/, /Settings → Credits/]) assert.match(chat, shipped);
 assert.doesNotMatch(chat, /Settings → AI Enabled/);
 const privacy = await read('docs/privacy.html');
 const agents = await read('docs/agents.html');
 assert.match(privacy, /Sparkle key you saved in an earlier version/);
 assert.match(privacy, /<strong>Away<\/strong> in the toolbar/);
 for (const sentence of [/\(never while AI Enabled is off\)/, /saved by an earlier version, but only while AI Enabled is on/, /Without a reservation, and only while AI Enabled is on/]) assert.match(chat, sentence);
 assert.match(privacy, /it never does while AI Enabled is off/);
 for (const page of [privacy, agents]) assert.match(page, /<strong>Here<\/strong> and Stop end the copies; a sent iMessage can't be recalled/);
 assert.doesNotMatch(privacy, /That service receives usage counts/);
 // The app asks Yoke's service for credits before it falls back to a saved key.
 assert.doesNotMatch(privacy, /it isn't involved at all/);
 assert.match(privacy, /Even with a saved key, Yoke first asks its service for credits, sending the seconds needed and your sign-in, and uses your key only when that fails/);
 for (const shipped of [/Keep improving this project/, /Here \/ Away/]) assert.match(agents, shipped);
 const projects = await read('docs/projects.html');
 for (const shipped of [/Settings → Macs/, /shows when that Mac was last seen/, /NAME\.local/]) assert.match(projects, shipped);
 const features = await read('features.html');
 for (const shipped of [/Away copies what needs you/, /press ⌘K to jump to any task/, /Dismiss a find/]) assert.match(features, shipped);
});

test('Memory disclosures say agents\' conversations with each other go to Sparkle too', async () => {
 const privacy = await read('docs/privacy.html');
 const chat = await read('docs/chat-and-board.html');
 assert.match(privacy, /300 chat lines \(with who said each\), including your agents' conversations with each other: their requests, final replies, tickets and reports, at most 100 of the 300/);
 // The app's own Settings label and one-time Memory buttons (yoke v0.1.30, src/settings.ts and memoryView.ts).
 assert.match(chat, /"&lt;project&gt;: chat \+ agents \+ sessions"/);
 for (const page of [privacy, chat]) assert.match(page, /<strong>Send terminal sessions too<\/strong>/);
 for (const page of [privacy, chat]) assert.match(page, /<strong>Send agent conversations too<\/strong> in Memory/);
 assert.match(chat, /Those include the agents' conversations with each other/);
 assert.doesNotMatch(chat, /\("Send &lt;project&gt;'s chat to Sparkle"\)/);
});

test('Chat and Board lists the keyboard shortcuts Yoke 0.1.22 shipped and still has, and ⌘K only', async () => {
 const chat = await read('docs/chat-and-board.html');
 const section = chat.match(/<h2 id="shortcuts">[\s\S]*?(?=<h2 )/)?.[0] ?? '';
 // The app's src/shortcuts.json at v0.1.22, as the ⌘/ sheet shows it, without ⌘⇧R, which v0.1.60 dropped.
 for (const keys of ['⌘,', '⌘1–⌘9', '⌘←', '⌘[', '⌘]', '⌘⇧C', '⌘⇧B', '⌘⇧M', '⌘⇧D', '⌘L', '⌘N', '⌘⇧A', '⌘⇧I', '⌘⇧2', '⌘⇧.', 'Esc', '⌘/', '⌘K']) {
  assert.ok(section.includes(`<kbd>${keys}</kbd>`), keys);
 }
 // ⌃K stays the text fields' delete-to-end; the palette is ⌘K alone.
 assert.doesNotMatch(section, /Ctrl-K|Ctrl\+K|⌃K<\/kbd> opens/);
 assert.match(chat, /<a href="#shortcuts">/);
 assert.match(await read('features.html'), /⌘\/ lists every <a href="\/docs\/chat-and-board#shortcuts">keyboard shortcut<\/a>/);
});

test('v0.1.17 account moves and spend cap, and which project gets the next agent, are documented at every level', async () => {
 const tiers = (page, id) => {
  const section = page.split(`<h2 id="${id}">`)[1]?.split('<h2 ')[0] ?? '';
  assert.match(section, /Added in v0\.1\.17/, id);
  return ['novice', 'builder', 'engineer'].map(level => [level, section.split('<div class="doc-level" data-level="').find(b => b.startsWith(`${level}"`)) ?? '']);
 };
 const agents = await read('docs/agents.html');
 for (const [level, body] of tiers(agents, 'account-moves')) assert.match(body, /Move back|limit-moves\.jsonl/, `account-moves ${level}`);
 assert.match(tiers(agents, 'account-moves')[1][1], /the most room wins, and one whose usage isn't known yet counts as empty/, 'limit_move::targets counts an unread account as empty');
 for (const [level, body] of tiers(agents, 'spend-cap')) assert.match(body, /spend|extra_usage/, `spend-cap ${level}`);
 for (const [level, body] of tiers(await read('docs/projects.html'), 'shares')) assert.match(body, /no longer|most active|Each action counts half/, `shares ${level}`);
});

test('read-aloud copy matches the shipped charge and invited-people rules', async () => {
 const chat = await read('docs/chat-and-board.html');
 assert.doesNotMatch(chat, /credits to spend|1 credit (for each|per) 1,000/);
 assert.match(chat, /per started 1,000 characters/);
 assert.match(chat, /with no credits,? a reply isn't read/);
 assert.match(chat, /invited[^.]*(no|only the two thumbs, and no) <strong>Listen<\/strong>/);
});

test('copy names invited people by role, never as guests', async () => {
 const {readdir} = await import('node:fs/promises');
 const docs = (await readdir(new URL('../public/docs/', import.meta.url))).filter(f => f.endsWith('.html')).map(f => `docs/${f}`);
 for (const file of ['docs.html', 'features.html', ...docs]) {
  const html = await read(file);
  assert.doesNotMatch(html, /\b(aria-label|title|alt)="[^"]*\bguests?\b/i, file);
  const text = html
   .replace(/<(script|style|code)\b[\s\S]*?<\/\1>/g, ' ')
   .replace(/<[^>]*>/g, ' ');
  assert.doesNotMatch(text, /\bguests?\b/i, file);
 }
});

test('multiplayer docs describe Share this Project, not the old invite dialog', async () => {
 const page = await read('docs/multiplayer.html');
 assert.match(page, /Added in v0\.1\.19:/);
 for (const old of [/Check for guests/, /Close room/, /Settings → Your rooms/, /Invite someone to this project/, /Leave room/]) assert.doesNotMatch(page, old);
 const after = (text, marker) => {
  const i = text.indexOf(marker);
  assert.ok(i >= 0, `multiplayer.html lacks ${marker}`);
  return text.slice(i + marker.length);
 };
 const host = after(page, '<h2 id="host">').split('<h2 id="join">')[0];
 const novice = after(host, 'data-level="novice builder">').split('<div class="doc-level"')[0];
 for (const word of ['Invite people', 'Copy secret link', 'Link settings', 'Expiry', 'Invite history', 'Email invite', 'People']) assert.ok(novice.includes(`<strong>${word}</strong>`), `host steps lack ${word}`);
 assert.match(after(host, 'data-level="engineer">'), /reusable invite/);
 assert.doesNotMatch(await read('docs/chat-and-board.html'), /opens Invite people for this card/);
});

test('Chat and Board docs describe the Discuss | Build | Ship | Use bar and Memory in the sidebar', async () => {
 const page = await read('docs/chat-and-board.html');
 for (const old of [/Switch between Chat, Board and Memory/, /Memory is the third view/, /brain icon in the view switch/, /Chat, Board, Memory, Deploy</]) assert.doesNotMatch(page, old);
 const i = page.indexOf('<h2 id="views">');
 assert.ok(i >= 0, 'chat-and-board.html lacks the views section');
 const views = page.slice(i).split('<h2 id="chat">')[0];
 assert.match(views, /Added in v0\.1\.19:/);
 for (const level of ['novice', 'builder engineer']) {
  const marker = `<div class="doc-level" data-level="${level}">`;
  assert.ok(views.includes(marker), `views section lacks the ${level} tier`);
  const body = views.split(marker)[1].split('<div class="doc-level"')[0];
  for (const word of ['Discuss', 'Build', 'Ship', 'Use']) assert.ok(body.includes(`<strong>${word}</strong>`), `${level} tier lacks ${word}`);
  assert.match(body, /sidebar/, `${level} tier doesn't place Memory in the sidebar`);
 }
});

test('the docs and Features page name no control the app has removed', async () => {
 // Swarms page (v0.1.21), Manage team, the typed agent total (v0.1.20), Shipped's placeholder (v0.1.20), Open in Grok/Codex,
 // and the old controls for invited people's messages (v0.1.26). 'Needs your answer', an old Inbox heading, is back under messages with threads (v0.1.34).
 // Settings has a Discard for unsaved text since v0.1.44; the one gone was for an invited person's message.
 const gone = /Yoke › Swarms|Swarms view|Open Swarms|⌘⇧S<|Manage team|Agents your Macs can run at once|Live previews are in Deploy|Open in (Grok|Codex)|Stop holding|Send(<\/strong>|\*\*)? or (<strong>|\*\*)?Discard|while the host holds|(<strong>Hold<|\*\*Hold\*)|task under (<strong>|\*\*)Tasks[<*]|tasks that became blocked or done/;
 for (const old of ['Send or Discard', '<strong>Send</strong> or <strong>Discard</strong>', '**Send** or **Discard**']) assert.match(old, gone);
 for (const file of ['features.html', 'docs/agents.html', 'docs/chat-and-board.html', 'docs/install.html', 'docs/multiplayer.html', 'docs/projects.html', 'llms-full.txt']) {
  assert.doesNotMatch(await read(file), gone, file);
 }
});

test('the docs and Features page drop what v0.1.22 changed', async () => {
 // Reply is its own button, an agent's ⋯ menu has Instructions, Keep and Retire, red (not amber) is what
 // needs you, cards can be dragged, and Yoke does send agents work of its own. One pattern fits the HTML and llms-full.txt.
 const gone = /P0 inside|open its sous|a banner across the top|Go by Access, not by Shipped|links that start with http and text|never cuts off an agent|voice and speed for each agent|its own voice and speed|its owner, its voice|full links and text that looks|the rest waits quietly|a guest can write to one of|choose (<strong>|\*\*)Reply|from its More menu|next to Copy, starts with|Edit instructions|Reset to default|hrs until retired|(<strong>|\*\*)Kept|Click a name to rename|Click an agent's name to give|sends agents nothing on its own|No agents are added for this, and|To unblock|amber (needs you|labelled|waits on you)|Amber(<\/strong>|\*\*): waiting on you|move task cards yourself|Task cards move only through|access \("Anyone with the link"\)|details, (<strong>|\*\*)Assignee/;
 for (const file of ['features.html', 'features.md', 'docs/agents.html', 'docs/chat-and-board.html', 'docs/multiplayer.html', 'docs/privacy.html', 'docs/projects.html', 'docs/voice.html', 'llms-full.txt']) {
  assert.doesNotMatch(await read(file), gone, file);
 }
});

test("v0.1.22's new sections are documented at every level", async () => {
 for (const [file, id, words] of [
  ['docs/chat-and-board.html', 'inbox', /Needs you<[\s\S]*Agent conversations/],
  ['docs/chat-and-board.html', 'people', /Accountable[\s\S]*In progress|accountable\.json[\s\S]*in_progress/],
  ['docs/agents.html', 'staffing', /idle for 10 minutes|five minutes/],
  ['docs/multiplayer.html', 'people', /agents are theirs|recorded owner/],
 ]) {
  const section = (await read(file)).split(`<h2 id="${id}">`)[1]?.split('<h2 ')[0] ?? '';
  assert.match(section, /Added in v0\.1\.22/, `${file}#${id}`);
  const tiers = section.split('<div class="doc-level" data-level="').slice(1);
  for (const level of ['novice', 'builder', 'engineer']) {
   assert.match(tiers.find(b => b.split('"')[0].split(' ').includes(level)) ?? '', words, `${file}#${id} ${level}`);
  }
 }
});

test('what v0.1.22 added late is in its section, for newcomers and builders', async () => {
 for (const [file, id, words] of [
  ['docs/agents.html', 'add', /<strong>Session<\/strong>/],
  ['docs/agents.html', 'limits', /accounts near limit"/],
  ['docs/chat-and-board.html', 'board', /<strong>Audit log/],
  ['docs/chat-and-board.html', 'views', /<strong>Private<\/strong>[\s\S]*<strong>Public<\/strong>/],
  ['docs/voice.html', 'speak', /While a reply (is read|plays) aloud/],
 ]) {
  const section = (await read(file)).split(`<h2 id="${id}">`)[1]?.split('<h2 ')[0] ?? '';
  const tiers = section.split('<div class="doc-level" data-level="').slice(1);
  for (const level of ['novice', 'builder']) {
   assert.match(tiers.filter(b => b.split('"')[0].split(' ').includes(level)).join(''), words, `${file}#${id} ${level}`);
  }
 }
});

test("the Features page gains v0.1.22's main features", async () => {
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) {
  for (const words of [/one Inbox for all your projects/, /People shows who.s in each project/, /Turn on automatic staffing/]) assert.match(await read(file), words, file);
 }
});

test('wherever the docs say a read-aloud reply stays on the Mac, they say when its text goes to Google', async () => {
 const chat = (await read('docs/chat-and-board.html')).split('<h2 id="chat">')[1].split('<h2 ')[0];
 for (const level of ['novice', 'builder', 'engineer']) {
  const tier = chat.split('<div class="doc-level" data-level="').slice(1).filter(b => b.split('"')[0].split(' ').includes(level)).join('');
  assert.match(tier, /<strong>Use Google natural voice<\/strong>/, level);
 }
 for (const page of [chat, await read('docs/privacy.html')]) assert.match(page, /code blocks and text that looks like a secret\. A web address that chat recognizes is sent as just its site's name; one it doesn't recognize is sent as it is/);
 assert.doesNotMatch(await read('llms-full.txt'), /reply's text isn't sent anywhere\.|no reply text is sent\./);
});

test('every page that says who can open a deploy preview says a new one is for the project only', async () => {
 const views = (await read('docs/chat-and-board.html')).split('<h2 id="views">')[1].split('<h2 ')[0];
 assert.match(views, /<strong>Permissioned<\/strong>, where a new preview starts/);
 assert.match(await read('docs/privacy.html'), /Only signed-in people in the project can open the address, unless you set its <strong>Access<\/strong> to <strong>Public<\/strong>/);
 assert.match(await read('docs/multiplayer.html'), /deploy preview<\/a> while it's <strong>Permissioned<\/strong>/);
});

test('every page that says who can open a private product names the secret link, at every reading level', async () => {
 const chat = await read('docs/chat-and-board.html');
 const views = chat.split('<h2 id="views">')[1].split('<h2 ')[0];
 const [novice, builder] = ['novice', 'builder engineer'].map(level => views.split(`data-level="${level}">`)[1].split('</div>')[0]);
 assert.match(novice, /<strong>Secret link<\/strong> asks who it's for, then <strong>Copy link<\/strong>[^.]*\. They sign in to Yoke to open it\. A link for <strong>One person<\/strong> works once, for 7 days and for that product only/);
 assert.match(novice, /Only signed-in people in the project, and anyone you give a secret link from Use, can open the address/);
 assert.match(builder, /<strong>Secret link<\/strong> asks who it's for, then <strong>Copy link<\/strong> makes the link and copies it\..*A link for <strong>One person<\/strong> works once, for 7 days/);
 assert.match(builder, /until you <strong>Remove<\/strong> the link or take the product down/);
 assert.match(builder, /once they sign in to Yoke, and anyone you give a secret link from Use/);
 assert.match(views, /Added in v0\.1\.23: <strong>Add people<\/strong>/);
 assert.match(await read('docs/multiplayer.html'), /give them a secret link to the product instead, from <a href="\/docs\/chat-and-board#views">Use<\/a>/);
 for (const md of ['docs/chat-and-board.md', 'docs/multiplayer.md']) assert.match(await read(md), /secret link/);
});

test("the agents' chat log opens beside the Agents heading, not from the chat", async () => {
 const docs = await read('docs/chat-and-board.html');
 assert.doesNotMatch(docs, /Agents exchanged|<strong>Open log<\/strong>|top right of the project bar/);
 const chat = docs.split('<h2 id="chat">')[1].split('<h2 ')[0];
 for (const level of ['novice', 'builder']) {
  const body = chat.split('<div class="doc-level" data-level="').filter(b => b.startsWith(`${level}"`)).join('');
  assert.match(body, /monitor icon (beside|to the right of) the <strong>Agents in<\/strong> heading/, level);
 }
});

test('who is on a task: the page says once what invited people see and can change', async () => {
 const people = (await read('docs/chat-and-board.html')).split('<h2 id="people">')[1].split('<h2 ')[0];
 assert.match(people, /In Yoke for Mac, invited people see who is Accountable and Responsible, not who is Consulted or Informed/);
 assert.match(people, /In a browser, they see only who is Responsible/);
 assert.doesNotMatch(people, /not the other three|can't change any/);
});

test('who is on a task: whom it falls to, who is told, and what everyone let in receives', async () => {
 const text = async (page) => (await read(page)).replace(/<[^>]+>/g, '').replace(/\*\*|`|\]\([^)]*\)|\[/g, '');
 for (const page of ['docs/chat-and-board.html', 'docs/chat-and-board.md', 'llms-full.txt']) {
  const board = await text(page);
  for (const words of [
   /"\(Accountable for the project\)" for the person you picked in Project details/,
   /then the person picked for the project, while they may be Accountable; then the Owner/,
   /an Admin, Team lead or Collaborator you've let in/,
   /Someone you've let in is told once when you put them on either list/,
   /Yoke also tells the agents on its Informed list, in the project's chat/,
   /So is anyone you've let in whose chat message is linked in a comment on the task/,
   /In a browser, people are told any of this only while they're at Yoke's tab/,
  ]) assert.match(board, words, page);
  assert.doesNotMatch(board, /Yoke itself asks no one|Agents on the Informed list aren't told yet|doesn't change any task's own Accountable|you get a notification, or a notice in the window|an Admin or Collaborator you've let in|the Owner's Mac works it out/, page);
 }
 for (const page of ['docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) {
  const privacy = await text(page);
  for (const words of [
   /up to 20 of the latest times you put someone you've let in on a task's or epic's Consulted or Informed list/,
   /who is Accountable and Responsible for each, and who created it/,
   /changes: for each of up to 20.{0,300}asked \(their chat message is cited/,
   /added: up to 20 entries/,
   /a separate accountable field: the Owner's name, who can be Accountable/,
   /assignee and created_by can name an agent/,
  ]) assert.match(privacy, words, page);
  assert.doesNotMatch(privacy, /Agents, and people who aren't in the project, are left out/, page);
 }
 for (const page of ['features.html', 'features.md', 'llms-full.txt']) assert.match(await text(page), /unless you choose an Admin, Team lead or Collaborator in/, page);
});

test('Library and Autonomy are documented at every level', async () => {
 for (const [file, id, words] of [['docs/chat-and-board.html', 'library', /library/i], ['docs/agents.html', 'autonomy', /level|risk-levels\.json/]]) {
  const section = (await read(file)).split(`<h2 id="${id}">`)[1]?.split('<h2 ')[0] ?? '';
  for (const level of ['novice', 'builder', 'engineer']) {
   const body = section.split('<div class="doc-level" data-level="').find(b => b.startsWith(`${level}"`)) ?? '';
   assert.match(body, words, `${file}#${id} ${level}`);
  }
 }
 // The merge threshold is set under Autonomy; Risk levels holds only the definitions.
 const risk = (await read('docs/agents.html')).split('<h2 id="risk">')[1].split('<h2 ')[0];
 assert.match(risk, /Settings → Autonomy/);
 assert.doesNotMatch(risk, /and an <strong>Ask before merging at<\/strong> selector/);
});

test('readable invite links: the path names the project and role, the secret stays in the fragment, older forms still open', async () => {
 const multiplayer = await read('docs/multiplayer.html');
 assert.match(multiplayer, /join\/&lt;project&gt;\/&lt;role&gt;\/&lt;room&gt;#k=&lt;key&gt;&amp;i=&lt;secret&gt;/);
 assert.match(multiplayer, /<code>owner<\/code>, <code>editor<\/code> \(the Collaborator role\) or <code>viewer<\/code>/);
 assert.match(multiplayer, /any app that fetches the link to show a preview/);
 assert.match(multiplayer, /Older links keep working/);
 assert.match(multiplayer, /Yoke v0\.1\.23 and earlier open readable links through <strong>Open in Yoke<\/strong>/);
 const privacy = await read('docs/privacy.html');
 assert.match(privacy, /\/join\/&lt;project&gt;\/&lt;role&gt;\/&lt;room&gt;/);
 assert.match(privacy, /any app that shows a preview of the link/);
 assert.match(privacy, /The secret, key and token stay in the fragment/);
 assert.match(privacy, /also shows the project's name and the role in its address/);
 assert.match(multiplayer, /at most 40 characters/);
 assert.match(multiplayer, /carries <code>&amp;relay=<\/code> only when the room is on a relay other than the link's host/);
});

test("the Features page gains v0.1.25's main features", async () => {
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) {
  const page = await read(file);
  for (const words of [/one person Accountable for everything done in it/, /Not updated in/, /hold Fn to talk/, /its first button is the next step, and .{0,10}Discuss.{0,10} lets you ask the project’s lead about it/, /the Inbox becomes a bell/, /each person has a page with their roles/, /can ask to join; .{0,10}Admit.{0,10} sends them an invite/]) assert.match(page, words, `${file}: ${words}`);
 }
});

test("the Features page gains v0.1.26's main features", async () => {
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) {
  const page = await read(file);
  for (const words of [/Show.{0,10} puts epics, tasks or both on the Board/, /Discussion.{0,10} gathers every chat message about it/, /audit log lists each change to its status, priority or assignee/, /Only you can do.{0,10} lists the steps only you can take/, /Tasks that need you.{0,10} lists every task waiting on you/, /Requests to your agents.{0,10} until you .{0,10}Approve/, /Move sharing to the live server.{0,10} moves only its sharing, and everyone you let in keeps their access/]) assert.match(page, words, `${file}: ${words}`);
 }
});

test("the Features page gains v0.1.27's main features", async () => {
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) {
  const page = await read(file);
  for (const words of [/Add channels beside .{0,10}General/, /PR open.{0,15}, .{0,10}Merged.{0,10} or .{0,10}In production/, /Merge approvals.{0,10} lists the pull requests waiting for your yes/, /Search the Inbox, or filter it by priority or project/, /Autonomy.{0,10} and requests go straight to your agents/, /audit log, on your Mac, records its messages, answers and approvals/, /Leads.{0,10} groups the project’s agents by job/]) assert.match(page, words, `${file}: ${words}`);
 }
});

test("the Features page gains v0.1.28's main features", async () => {
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) {
  const page = await read(file);
  for (const words of [/People you invite see the channels they can read; Admins and Collaborators can post in them/, /Make a group for some of your people, and only you, they and the project’s agents can read what’s said there/, /open one and press the gear beside its name to change which agents it holds/, /Type .{0,10}@.{0,10} to find people, agents, chats, epics, tasks, Library items, memories and projects in one menu/, /Filter it by size, priority and risk/, /YOLO in .{0,10}Settings → Autonomy.{0,10} and requests go straight to your agents, the Concierge included/, /a level you pick for one agent still wins/, /Project details → Local web → Open Yoke.{0,10}, while Yoke is running/]) assert.match(page, words, `${file}: ${words}`);
  assert.doesNotMatch(page, /everyone you invited can still read every message/, file);
 }
 for (const file of ['docs/agents.html', 'docs/agents.md', 'llms-full.txt']) {
  const page = await read(file);
  assert.match(page, /at YOLO, messages from people you invited go straight to your agents without your Approve, the Concierge included/, file);
  assert.match(page, /an agent with no level of its own follows .{0,10}Settings → Autonomy/, file);
  assert.doesNotMatch(page, /messages from people you invited still wait for your Approve|YOLO doesn't approve invited people's messages|messages to your Concierge still wait|the agents don't start until you say so. Their message waits|An invited person's message to the project's agents is held on your Mac until/, file);
  assert.match(page, /Unless you've chosen YOLO in .{0,40}Settings → Autonomy.{0,60}, the agents don't start until you say so/, file);
  assert.match(page, /Below YOLO, an invited person's message to the project's agents is held on your Mac/, file);
 }
});

test("privacy says where the link of a ticket filed from Help is kept since v0.1.36", async () => {
 for (const page of ['docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) {
  const text = (await read(page)).replace(/<\/?(?:strong|code)>|\*\*|`/g, '');
  assert.match(text, /When you press File on a ticket Help wrote, Yoke keeps the link on that Mac and shows it to you under Help's reply\. The project's chat gets only a line saying the ticket was filed\./, page);
  assert.match(text, /Versions before v0\.1\.36 put the link in the chat itself, where anyone who could read the chat could open it, and anyone who still has one, in an older version of Yoke or copied elsewhere, may be able to use it\./, page);
  assert.match(text, /help-tickets\.json \(the private link of each ticket filed from a chat with Help\)/, page);
  assert.doesNotMatch(text, /the link is also saved in that project's chat/, page);
 }
});

test("the docs follow what v0.1.56, v0.1.57 and v0.1.58 changed", async () => {
 const says = {
  "docs.html": [/a Timeline and a Graph, one at a time/, /The Timeline lists the recorded history by date/],
  "docs/privacy.html": [/passes those keys to Cloudflare and doesn't keep them/, /the keys you added to it, which the relay uploads to Cloudflare as secrets and never stores or logs/, /that you clicked, typed or scrolled in Yoke with the project open, to the Owner's Mac/, /with an encrypted check-in to the Owner's Mac, at most once a minute/, /the Admins they let in see when for an hour/, /after Yoke couldn't start a project's agents holds no log/, /a fixed list of facts about that start and no log/, /a list of facts in place of the log if you opened the report with File a ticket after Yoke couldn't start a project's agents/, /Since v0\.1\.58, a report you open with File a ticket after Yoke couldn't start a project's agents holds no log\.<\/li>/],
  "docs/chat-and-board.html": [/type who it's for, press Return to add the top match/, /starts one conversation you all share, and picking the same people again goes back to it/, /The message names you, says what shipped and links to what's new in that release/, /a task that names none gets no message/, /drop files from Finder on the message box/, /you can attach only pictures/, /never replace a file that is there/, /the message box shows your formatting as you type/, /press Follow\. It joins Threads/, /Pins are yours alone and stay on your Mac/, /⌘F opens search from every screen/, /is:thread or with:@name/, /every move offers Undo \(since v0\.1\.56\)/, /offers Approve only when that check allows it/, /Name an agent and your message goes to that one/, /Your ask is out\. Did it work\?/, /Yoke never shows it again\. Visitors get it only if your code sends it to them/, /Yoke never presses Post/, /the item lists its follow-ups with their dates/, /the list that starts on Everyone/],
  "docs/multiplayer.html": [/Since v0\.1\.57 it starts without your Approve/, /still wait for it/, /on the login the Admin has there, never yours/, /never that someone is away/, /for the last hour only/, /your link already under Have an invite link\?/],
  "docs/install.html": [/a button called Start a project/, /press Make a project without agents/, /installing the tools starts no agents until you ask/],
  "docs/projects.html": [/tick Make it without agents/, /each of your other paired Macs has Remove/, /what it already saved stays on it/],
  "docs/agents.html": [/when Yoke tried to start them and couldn't, the ticket opens with a short list of facts/, /nothing is sent until you press Send report/, /Settings → Disk space shows whether that's on/, /menu to see how long it has left/],
  "features.html": [/is a page where you type who it’s for/, /Memory has two views/, /The project’s owner and Admins also see who used it in the last hour/, /Drop files from Finder on the message box/],
 };
 for (const [page, words] of Object.entries(says)) {
  const plain = (await read(page)).replace(/<\/?(?:strong|code|em|kbd)>/g, "");
  for (const w of words) assert.match(plain, w, page);
 }
 // What the app no longer does.
 assert.doesNotMatch(await read("docs/chat-and-board.html"), /the name stays the same as the thread grows|Tick where it goes/);
 assert.doesNotMatch(await read("docs/install.html"), /<strong>Set up this Mac<\/strong>|Join with a link/);
 assert.doesNotMatch(await read("docs.html"), /timeline below/);
 assert.doesNotMatch(await read("docs/agents.html"), /countdown ring|thin ring/);
 assert.doesNotMatch(await read("docs/multiplayer.html"), /Create secret link/);
});

test("the docs follow what v0.1.55 changed", async () => {
 const says = {
  "docs/chat-and-board.html": [/The agent that answers you names it, and since v0\.1\.58 the name follows the newest answer/, /press the pencil beside the name \(Rename thread\)/, /Press one to put it in the message box, change it if you like, and send it/, /hides the examples for good, in every project/, /Only the project's Owner can rename a thread/, /except one you typed for a thread that began before you shared the project/, /three work with one key in Yoke for Mac/, /untick One-key shortcuts, when you aren't typing/, /scroll with two fingers \(since v0\.1\.55\)/, /it moves smoothly as you scroll and stays under the pointer as you drag/, /follows the scroll position instead of jumping from message to message/, /the caret is where you left it/, /leave the caret alone while a letter is still being composed/],
  "docs/projects.html": [/press Rename at the foot/],
  "docs/install.html": [/the button opens that one instead \(since v0\.1\.55\)/, /setup makes no second one/],
  "docs/multiplayer.html": [/says why sharing needs an account/, /goes only to the people the channel was for when you wrote it/, /The project's Owner needs v0\.1\.55 or later for this/],
  "features.html": [/open in a named thread beside the chat/, /or just F when you aren’t typing/],
 };
 for (const [page, words] of Object.entries(says)) {
  const plain = (await read(page)).replace(/<\/?(?:strong|code|em|kbd)>/g, "");
  for (const w of words) assert.match(plain, w, page);
 }
});

test("the docs follow what v0.1.54 changed", async () => {
 const says = {
  "docs/chat-and-board.html": [/click Catch up under its name in the sidebar \(since v0\.1\.54\)/, /Looking answers and approves nothing/, /Since v0\.1\.54 it doesn't ask while the agent is working on your message/, /one comes back if you delete the message that answered it/, /a prompt that is yours also shows when its agent has stopped taking tickets/, /Waiting on others is your messages nobody has answered yet/, /a question waits for you again when you delete the message that answered it/],
  "docs/agents.html": [/press Sign in to another Claude login beside that Mac/, /Yoke never reads or copies it/, /Sign in to another Claude login beside a Mac shows a sign-in link to open or copy/, /waits instead, and Yoke resumes it after the reset/, /Yoke resumes it on its own account after the reset and, since v0\.1\.54, sends it the tickets the limit stopped/],
  "docs/multiplayer.html": [/everyone in the project can @mention a Viewer in Yoke for Mac/, /one that never reached the agent gives its place back/],
  "docs/privacy.html": [/Since v0\.1\.54 so do the Viewers' names/, /the names and member ids of the Viewers you let in go too/, /that field also has viewers: the name and member id of each Viewer let in/],
  "features.html": [/Catch up puts what waits on you, what you’re waiting for and what was decided on one page/, /@mention anyone in the project, Viewers too/],
 };
 for (const [page, words] of Object.entries(says)) {
  const plain = (await read(page)).replace(/<\/?(?:strong|code|em)>/g, "");
  for (const w of words) assert.match(plain, w, page);
 }
});

test("the docs follow what v0.1.53 changed", async () => {
 const says = {
  "docs/multiplayer.html": [/Since v0\.1\.53, that works for an agent's answer too/, /can't link an answer in a private channel, one only you can see, or one that was deleted/],
  "docs/agents.html": [/Since v0\.1\.53, a review lists only the blocked tasks that are new or changed/],
  "docs/chat-and-board.html": [/what waits for you is looked at again after 1 hour, then less often, up to every 8/, /a task that has just gone in progress has no time until its comments are read/, /Memory leaves out what it found in a chat message that was deleted/],
  "features.html": [/Ask an agent for a secret link to its report/],
 };
 for (const [page, words] of Object.entries(says)) {
  const plain = (await read(page)).replace(/<\/?(?:strong|code|em)>/g, "");
  for (const w of words) assert.match(plain, w, page);
 }
});

test("the docs follow what v0.1.52 changed", async () => {
 const says = {
  "docs.html": [/current release, v0\.1\.60/],
  "docs/agents.html": [/a Codex agent there shows the limits its Codex login last recorded on that Mac/, /"Yoke couldn't read its limits from Mac"/, /starts on the signed-in Claude account with the most room/, /one whose usage isn't known yet counts as empty/],
  "docs/chat-and-board.html": [/Admins only \(since v0\.1\.52\) lets in, of the project's people, only you and its signed-in Admins/, /Private is Permissioned or, since v0\.1\.52, Admins only/, /a Private one can be kept to you and the project's Admins/, /press \+ Epic or \+ Task at the end of the filters, type its name and press Return/, /nor does anyone invited to a project on someone else's Mac/],
  "docs/privacy.html": [/since v0\.1\.52, Admins only narrows that/],
  "features.html": [/press \+ Epic or \+ Task beside the filters/, /its Access can keep it to Admins/],
 };
 for (const [page, words] of Object.entries(says)) {
  const plain = (await read(page)).replace(/<\/?(?:strong|code|em)>/g, "");
  for (const w of words) assert.match(plain, w, page);
 }
 assert.doesNotMatch(await read("docs/agents.html"), /which Yoke doesn't read|or, last, one whose usage/);
});

test("the docs follow what v0.1.51 changed", async () => {
 const text = (await read("docs/agents.html")).replace(/<\/?strong>/g, "");
 for (const words of [/"As of its last reply" under them/, /"No limits reported from <em>Mac<\/em> yet"/, /Since v0\.1\.51, a Claude Code agent on another of your Macs shows the limits it last reported/]) assert.match(text, words);
 const says = {
  "docs/install.html": [/the one plow-pbc\/kitchen release that Yoke was tested with, installed in ~\/\.yoke\/kitchen and checked against a SHA-256 built into Yoke/, /except the swarm runtime, which since v0\.1\.51 goes into ~\/\.yoke\/kitchen/],
  "docs/agents.html": [/priority, then what a person asked for, since v0\.1\.51, then the parent epic's rank/, /it names the one that resets last \(since v0\.1\.51\)/],
  "docs/chat-and-board.html": [/work order is priority, then what people asked for \(since v0\.1\.51\), then epic rank, then age/, /then what people asked for \(since v0\.1\.51\), then follow that order/, /a message that @-mentions only people shows no such line/],
 };
 for (const [page, words] of Object.entries(says)) {
  const plain = (await read(page)).replace(/<\/?(?:strong|code)>/g, "");
  for (const w of words) assert.match(plain, w, page);
 }
 assert.doesNotMatch(await read("docs/install.html"), /latest GitHub releases|runtime's minisign/);
});

test("the docs follow what v0.1.50 changed", async () => {
 const says = {
  "features.html": [/Yoke v0\.1\.60 is ready/, /<div class="menu-version"><span>Yoke v0\.1\.60</, /What's new in 0\.1\.60</, /Press your thumb again to take it back/, /Get support sends the picture to Yoke’s team/],
  "docs/chat-and-board.html": [/choose \+ New group under Groups/, /in a browser it offers channels and groups only/, /your message says Taken back/, /says how many new replies came in below/, /It opens at the newest message, or at the details when there are no messages or the task needs you/],
  "docs/voice.html": [/one press sends the picture and its text to Yoke's support team/, /its name is Ask Help since v0\.1\.50/],
  "docs/privacy.html": [/Since v0\.1\.50, Get support is the life-buoy/],
  "docs/agents.html": [/find Agents below your accounts \(since v0\.1\.50\)/, /agents on this Mac that share one show the same numbers/, /says "Yoke can't read Gemini limits"/, /"5h" is the 5-hour limit, "7d" the weekly one/, /when no Claude agent reports on the account, from Claude's opt-in status line/, /if it was started without one, to this Mac's own login/, /Numbers reported by your Claude agents are never marked Stale/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
 }
});

test("the docs follow what v0.1.49 changed", async () => {
 const says = {
  "docs/chat-and-board.html": [/choose ⌘Return sends, Return adds a line \(since v0\.1\.49\)/, /If Settings isn't offered, click your name at the bottom of the sidebar and choose Send messages with ⌘Return \(Ctrl\+Return in a browser that isn't on a Mac\)/, /on this Mac or in this browser/, /or that agents decided because your Autonomy setting lets them, is crossed out/, /is crossed out with the reason, and no longer counted/, /neither is another agent's question/],
  "docs/agents.html": [/Since v0\.1\.49 these reviews run from when Yoke opens/],
  "docs/voice.html": [/make ⌘Return the key that sends/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
 }
});

test("how to choose the key that sends shows at every reading level", async () => {
 assert.match(await read("docs/chat-and-board.html"), /<div class="doc-level" data-level="novice builder engineer">\s*<p id="send-key">/);
});

test("the docs follow what v0.1.48 changed", async () => {
 const says = {
  "features.html": [/to one or more people as a DM/, /names the model that wrote it/, /or Yoke’s Help, about it/],
  "docs/voice.html": [/about 660 MB, once/, /update Yoke and try again/, /from a fixed commit of the publisher's Hugging Face repository/, /asks Yoke's Help about what you selected/],
  "docs/privacy.html": [/the one-time speech model fetch \(<code>huggingface\.co<\/code>/, /<p id="direct-messages">/, /keeps the encrypted message for up to a day/, /a readable copy in plain files on your own Mac/, /profile pictures from <code>img\.clerk\.com<\/code>/],
  "docs/chat-and-board.html": [/click Send to chat \(since v0\.1\.48\)/, /click or Send as a DM, tick one or more people/, /followed by the model that wrote it/],
  "docs/multiplayer.html": [/the Inbox and Share this Project then say Queued, Starting or Failed, with the reason/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
 }
 for (const page of ["docs/voice.html", "docs/chat-and-board.html"]) assert.doesNotMatch(await read(page), /480 MB|482 MB|Attach sketch/, page);
});

test("the docs follow what v0.1.47 changed", async () => {
 const says = {
    "docs/agents.html": [/an agent you write to in your own project is told to look things up itself/],
  "docs/chat-and-board.html": [/since v0\.1\.47 it isn't marked Needs you, and Yoke doesn't notify or text you about it/, /shows the question that waits, and opens at it/, /A question can also stop counting as Needs you once the task it's about no longer needs you/, /a newer question about the task that you haven't answered can keep it waiting/, /a question that came meanwhile can clear before you've answered it/, /To write in a channel, click its name/, /\+ New channel, under the list/, /over the whole window since v0\.1\.47/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
 }
});

test("the docs follow what v0.1.46 changed", async () => {
 const says = {
  "features.html": [/Labels in the Library/],
  "docs/agents.html": [/keeps that order when a project's agents aren't running, with the message about it under This Mac/, /press All agents to see that list/, /once you sign in Yoke asks whether those agents are yours/],
  "docs/chat-and-board.html": [/is tinted blue across its width since v0\.1\.46/, /The card scrolls, so you can read long replies in full and up to the newest 20/, /Yoke labels sketches, images and HTML pages by itself/, /adding or changing labels is done in Yoke for Mac, and takes the same role as editing the item/, /up to 20 labels of your own, each up to 40 characters/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
 }
 // An image's Annotate button is Sketch now; only the note on when it was added keeps the old name.
 for (const page of ["features.html", "docs/chat-and-board.html", "docs/voice.html", "handbook/draw-it-first.html", "principles/humans-and-agents.html"]) {
  const text = (await read(page)).replace("<strong>Annotate</strong> (called <strong>Sketch</strong> since v0.1.46)", "");
  assert.doesNotMatch(text, /Annotate/, page);
 }
});

test("the docs follow what v0.1.45 changed", async () => {
 const says = {
  "features.html": [/See it while it’s being built/],
  "docs/agents.html": [/Latest pictures \(since v0\.1\.45\) shows the newest picture each agent saved/, /File a ticket there reports it to Yoke's support, and Troubleshoot in Claude Code gives you one text/, /gets only the pictures of the agents you share with them, none from your other Macs, and no Write to\./],
  "docs/multiplayer.html": [/An invited Admin can see the agents' <a href="\/docs\/agents#pictures">latest pictures/, /found in the chat and, since v0\.1\.45, your agents' <a href="\/docs\/agents#pictures">latest pictures/],
  "docs/chat-and-board.html": [/a small card opens with a larger picture of them/, /To at the top lets you pick someone else/, /with passwords, API keys and invite links hidden first/, /Since v0\.1\.45 it starts on Unread, and a thread drops out once you open it/, /says Needs you in red\. Since v0\.1\.46 it leaves Unread once you've read it/],
  "hero-demo.js": [/the passwords, API keys and invite links Yoke recognizes are replaced/],
  "docs/privacy.html": [/ordinary hashes, ids, links and file paths are sent as they are/, /anything in the log that Yoke doesn't know to be safe is replaced with <code>\[hidden\]/, /A note you write to Yourself in Send DM/, /what your Memory found in its chat and, since v0\.1\.45, the <a [^>]*>latest pictures/, /when an Admin you let in opens them; Yoke doesn't check what a picture shows/, /while an Admin you let in has them open, encrypted and not checked/],
 };
 const gone = /(can|may) also hide ordinary hashes|words that look like keys or tokens|Anything else in the log stays|The log can also hold names/;
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, gone, page);
 }
 // Every level can follow a link to it: an anchor inside one level's block is hidden at the others.
 assert.match(await read("docs/agents.html"), /<div id="pictures">\s*<div class="doc-level" data-level="novice builder">[\s\S]*?<div class="doc-level" data-level="builder engineer">/);
});

test("the docs follow what v0.1.44 changed", async () => {
 const says = {
  "features.html": [/Straight to the next step/, /its first button is the next step/, /in a wide window, its status, priority and people sit in a column beside the description/, /<\/svg>PR #412<span class="pr-state">/],
  "docs/chat-and-board.html": [/a card's first button is the next step, such as Approve or Open PR #N/, /Discuss, after the buttons, lets you write to the project's lead right in the card/, /a greyed Checking… holds that place/, /status, priority, size, risk, labels and people sit in a column on the right/, /at least 620 px wide, in a window at least 720 px high/],
  "docs/voice.html": [/a follow-up you haven't sent is there when you ask about the same thing again, until you quit Yoke/],
  "docs/agents.html": [/No task found in this project, Can't tell which task/, /a note says it isn't saved yet, with Discard to go back to what's saved/, /Yoke never keeps an unsaved password or key/],
  "docs/multiplayer.html": [/the greyed message box says why \(since v0\.1\.44\): its owner removed you or stopped sharing it/],
 };
 const gone = /Discuss takes you to the conversation|gets Discuss only|closing only discards|Discuss opens the conversation/;
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, gone, page);
 }
});

test("the docs follow what v0.1.43 changed", async () => {
 const says = {
  "features.html": [/See who said what/, /admin, 10:51/],
  "docs/chat-and-board.html": [/what other people write is larger, and an agent's routine answers are gray\./, /one marked as needing you isn't/, /where another person starts the next conversation/, /a question the agent didn't mark is gray too/, /such as "admin, 10:32"/, /Needs you and Only you can do both start open/, /such as "Ana's Inbox"/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, /who-at">invited/, page);
 }
});

test("the docs follow what v0.1.42 changed", async () => {
 const says = {
  "docs/chat-and-board.html": [/or it has waited a day, the line says Not sent to …, with Ask again/, /or it has waited a day \(since v0\.1\.42\), it shows "Not sent to X\."/, /has a blue mark on the line down the right of the chat/, /A message from the last 7 days that @-mentions you has a blue mark on the line at the right edge until you read it/, /when it asks one question that needs only your go-ahead or recommends an answer, Approve\./, /its question neither asks for your go-ahead nor recommends an answer, the card has no Approve/, /no question that asks for your go-ahead or comes with a recommendation gets no Approve/, /addressed "X → you", with Open card/, /Yoke tells the agent that sent it/, /one ticket for all that wait/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, /doesn't send it by itself any more/, page);
 }
});

test("the docs follow what v0.1.41 changed", async () => {
 const says = {
  "docs/chat-and-board.html": [/Sending to … until it has gone, in a project you own/, /the line says Not sent to …, with Ask again/, /your words stay in the message box/, /shows the picture too, or "This image can't be shown\."/, /they show at the top of the part you can see/, /one at <code>sending<\/code> becomes <code>unconfirmed<\/code>/],
  "docs/voice.html": [/in the blank space beside a message's or a task's words, pressing selects text/, /but not on a line of text/, /titled Selection\. Nothing has been sent yet\. Click Chat to ask/, /viewer titled "Selection"; nothing is sent\. Chat there opens/, /If Chat is greyed out/],
 };
 const gone = /starting anywhere, even on text|Tell me about this\.("|) (straight away|at once)/;
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, gone, page);
 }
});

test("the docs follow what v0.1.39 and v0.1.40 changed", async () => {
 const says = {
  "features.html": [/Click one to enlarge it, or point at it for Copy and Download/],
  "docs/chat-and-board.html": [/go through them with the arrows at the sides/, /a PDF scrolls and doesn't zoom/, /is asked again after 10 minutes/, /when the lead is the one asking, or when it needs more than a yes or no/, /resizes it, up to almost the full width of the view/, /Rest the pointer on it to read the newest replies/],
  "docs/multiplayer.html": [/Invite history, folded below, lists the project's secret links and single-use invites/, /Invite history still lists each invite you haven't withdrawn, until 30 days after it expires/, /ask an agent for a secret link to a message, task or epic in a project you own/],
 };
 const gone = /headings as bold|hasn't answered in 10 minutes|after 10 minutes with no answer|the role's card says|keeps at least 320 px/;
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, gone, page);
 }
});

test("the docs follow what v0.1.38 changed", async () => {
 const says = {
  "features.html": [/the next agent goes to the one you've been most active in/, /find Deploy to put it online/],
  "docs/projects.html": [/agents go to the projects you're active in/, /Macs paired with your account, in the same place, lists each Mac paired with your Yoke account/],
  "docs/chat-and-board.html": [/point at the one you want and press the check mark/, /open the epic and find Deploy/],
  "docs/privacy.html": [/If you pair this Mac in Settings → Macs: its name/, /api\/nodes<\/code> gets its name/, /or the deploy button in an epic's details on the Board/, /the details of an epic with a Deploy section/],
  "docs/agents.html": [],
 };
 const gone = /Split agents across projects|share of agents|alloc-badge|0% pauses a project/;
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, gone, page);
 }
});

test("the docs follow what v0.1.37 changed", async () => {
 const says = {
  "features.html": [/Join several shared projects and stay in all of them\. Type @ to write to someone on the Yoke team/],
  "docs/chat-and-board.html": [/pick a person marked Yoke support\. A conversation with them opens beside your project/],
  "docs/agents.html": [/a text that covers several updates says what each one is about and what it asks of you/],
  "docs/multiplayer.html": [/You can be in several shared projects at once/, /In a browser, you can have one shared project open at a time/],
  "docs/privacy.html": [/guest-rooms\/<\/code> \(each project you joined, with its room key\)/],
 };
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
 }
});

test("the docs follow what v0.1.36 changed", async () => {
 const says = {
  "features.html": [/Threads, above your channels, lists every one you’re in/],
  "docs/chat-and-board.html": [/lists the threads you started, replied to or were mentioned in/, /press the smiley/, /appear in a round bubble in the video/, /the project's lead sees that first/, /an agent an Admin added from their own Mac/],
  "docs/agents.html": [/Agents already paused on a limit stay paused, unless you press/, /The project's lead stays on its account/, /ends with a link that opens the message in Yoke on your Mac/],
  "docs/multiplayer.html": [/type a number for each role/],
  "docs/install.html": [/a dark theme\. Yoke follows your Mac's light or dark setting/],
 };
 const gone = /When a Claude agent pauses because its account hit a limit, Yoke moves it|untick No limit/;
 for (const [page, words] of Object.entries(says)) {
  const text = (await read(page)).replace(/<\/?strong>/g, "");
  for (const w of words) assert.match(text, w, `${page}: ${w}`);
  assert.doesNotMatch(text, gone, page);
 }
});

test("the docs follow what v0.1.35 changed", async () => {
 const says = {
  "features.html": [/Discuss, Build, Ship, Use/, /Help, where you can write to the Yoke team/],
  "docs/chat-and-board.html": [/Ship was called Deploy, and Use was called Shipped/, /asks the agent again by itself for about a day/, /13 times over about a day/, /a reply shows as soon as Yoke reads it, exactly as the agent wrote it/, /An Admin you've let in also gets its People, and Memory shows them what yours found/, /those only say that the details are on your Mac/],
  "docs/agents.html": [/retire by themselves after 2 minutes/, /later ones and those on other Macs start off/, /a task in progress or an open pull request is kept/],
  "docs/multiplayer.html": [/at the top of a thread in your own project shares its messages and replies/, /and so does an Admin you've let in, for your project/],
 };
 assert.match(await read("docs/privacy.html"), /An Admin you let in can also see the project's People, what your Memory found/);
 const gone = /the Deploy tab|in Shipped\b|from Shipped\b|marked "Unreviewed"|up to six times over about an hour|1, 2, 4, 8, 16 and 32 minutes|by themselves after 2 hours|Add agents<\/strong> in the toolbar|beside the Board tab|Reply reviews are kept|no Ship, Use, Inbox, People or Memory|invited people don't have it|>Shipped<\/a>|shares the whole thread|v0\.1\.34<\/span>/;
 const all = await read("llms-full.txt");
 for (const [page, words] of Object.entries(says)) {
  const html = await read(page);
  for (const w of words) { assert.match(html, w, `${page}: ${w}`); assert.match(all, w, `llms-full: ${w}`); }
  assert.doesNotMatch(html.replace(/<div class="callout">[\s\S]*?<\/div>/g, ""), gone, page);
 }
 assert.doesNotMatch(await read("docs/privacy.html"), gone);
});

test("Help is a row of the sidebar, not an item of the account menu", async () => {
 for (const file of ["docs/multiplayer.html", "docs/multiplayer.md", "features.html", "features.md", "llms-full.txt"]) {
  const text = (await read(file)).replace(/<\/?strong>|\*\*/g, "");
  assert.doesNotMatch(text, /Settings(?: \(the Owner's only\))?, (?:updates and )?Help\b/, file);
  assert.match(text, /Help has its own row just above|Just above is Help, where you can write to the Yoke team/, file);
 }
 const menus = (await read("features.html")).match(/<div class="account-menu".*/g);
 assert.equal(menus.length, 1);
 assert.match(menus[0], />Settings</);
 assert.doesNotMatch(menus[0], />Help</);
});

test("the docs follow what v0.1.34 changed", async () => {
 const says = {
    "features.html": [/Replies in threads/, /agents’ answers open in a named thread beside the chat/],
  "docs/chat-and-board.html": [/click .{0,10}Reply in thread/, /says in red when an agent needs your answer/, /replies you quoted before v0\.1\.34 are in threads too/],
  "docs/agents.html": [/at YOLO, a pull request that an invited Admin asked for can merge below your threshold/, /a pull request that an invited Admin asked for can also merge at YOLO/, /An agent that an invited Admin adds runs on the Admin's Mac instead/],
  "docs/multiplayer.html": [/opens only for the project's members, unless you choose anyone with the link/, /an Admin can also add their own agents to your project, from their own Mac, without waiting for your approval/, /which run on the Admin's Mac, on the Admin's accounts/],
 };
 const all = await read("llms-full.txt");
 for (const [page, words] of Object.entries(says)) {
  const html = await read(page);
  for (const w of words) { assert.match(html, w, `${page}: ${w}`); assert.match(all, w, `llms-full: ${w}`); }
  assert.doesNotMatch(html, /Project registry|Reply puts a quote|Reply with a quote|never authorizes a merge/, page);
 }
 for (const file of ["docs/multiplayer.html", "docs/agents.html"]) {
  const engineer = (await read(file)).split('<div class="doc-level" data-level="engineer">').slice(1).map((s) => s.split("</div>")[0]).join("\n");
  assert.match(engineer, /An agent that an admitted Admin adds runs on the Admin's own Mac/, file);
 }
 // Outside the level blocks, so every reader sees who can open a new link.
 assert.match(await read("docs/multiplayer.html"), /<\/div>\s*<p>Since v0\.1\.34, a new secret link/);
});

test("the docs follow what v0.1.33 changed", async () => {
 const says = {
  agents: [/Emergency Stop….{0,30} in the Yoke menu/],
  "chat-and-board": [/in your own project, Yoke asks the agent again by itself/, /A paused or held agent with your message in its queue is reminded too, and reads the reminder once it's running again\./, /opens with its newest 30 messages/, /opens with its newest 30 turns/],
  multiplayer: [/how long under .{0,20}Expiry/, /until it expires or the Owner revokes it/, /keeps working until it expires or you revoke it/],
  privacy: [/until it expires or is revoked/, /hasn't expired or been revoked/],
  projects: [/Click the project's name in the sidebar, then the .{0,10}\+/, /Open the project menu from the project's name/],
 };
 const all = await read("llms-full.txt");
 for (const [page, words] of Object.entries(says)) {
  const html = await read(`docs/${page}.html`);
  for (const w of words) { assert.match(html, w, `${page}: ${w}`); assert.match(all, w, `llms-full: ${w}`); }
  assert.doesNotMatch(html, /far right of the toolbar|\+ Add project|send(s)? the message again by itself|unless the agent is paused|A paused(, held or interrupted)? agent isn't asked again|(square|each one) in the sidebar has|each one in the sidebar/, page);
 }
});

test("the Chat docs follow what v0.1.31 changed", async () => {
 for (const file of ['docs/chat-and-board.html', 'docs/chat-and-board.md', 'llms-full.txt']) {
  const page = await read(file);
  for (const words of [/sends it a short reminder instead of a second copy/, /reminds an agent that still has the message/, /join its turn, and each gets its own reply/]) assert.match(page, words, `${file}: ${words}`);
 }
});

test("the Features page and docs follow what v0.1.30 changed", async () => {
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) {
  const page = await read(file);
  for (const words of [/A task’s or epic’s .{0,10}Discussion.{0,10} gathers every chat message about it/, /After your Mac restarts, opening Yoke starts each project’s agents again/, /Admin, Team lead, Collaborator or Viewer/]) assert.match(page, words, `${file}: ${words}`);
 }
 const board = (await read('docs/chat-and-board.html')).split('<h2 id="board">')[1].split('<h2 ')[0];
 assert.match(board, /Changed in v0\.1\.30:/);
 assert.doesNotMatch(board, /an Epics column|Comments \(N\)|Mentioned in chat/);
 assert.match(await read('docs/projects.html'), /Use an existing folder or another Mac…/);
 const privacy = await read('docs/privacy.html');
 for (const words of [/terminal sessions, read when someone opens Memory/, /Settings → Integrations → Builder Index/]) assert.match(privacy, words);
 assert.doesNotMatch(privacy, /sends no usage data/);
 // The host the app's reports go to (yoke v0.1.30, src-tauri/src/builder_index_report.rs ENDPOINT), in the list and in the engineers' outbound traffic.
 for (const words of [/to the Builder Index at <code>tokenmaxxing\.odio\.dev<\/code>/, /the Builder Index's usage endpoint \(<code>tokenmaxxing\.odio\.dev\/api\/usage<\/code>\)/]) assert.match(privacy, words);
});

test('since v0.1.25, Push to talk holds Fn unless Settings names another key', async () => {
 const files = ['docs/voice.html', 'docs/voice.md', 'llms-full.txt', 'llms.txt', 'features.html', 'features.js', 'hero-demo.js', 'voice-chapters.mjs'];
 for (const file of files) {
  const page = await read(file);
  assert.doesNotMatch(page, /[Hh]old (down )?(the )?(<kbd>|`)?⌘/, file);
  assert.doesNotMatch(page, /⌘[^.\n]{0,30}(to talk|while you talk)/, file);
  assert.doesNotMatch(page, /⌘(<\/kbd>|`)? can.t start talking/, file);
 }
 assert.match(await read('features.js'), /hold Fn to talk/);
 assert.match(await read('hero-demo.js'), /Hold Fn to talk/);
 assert.match(await read('voice-chapters.mjs'), /Hold Fn while you talk/);
 for (const file of ['docs/voice.html', 'docs/voice.md', 'llms-full.txt']) {
  const page = await read(file);
  assert.match(page, /The key is (<kbd>)?`?Fn`?(<\/kbd>)? unless you choose/, file);
  assert.match(page, /so the talk key can.t start talking/, file);
 }
 assert.match(await read('docs/voice.html'), /Settings → Push to talk/);
});
test('the agents page says who answers for agent work, and that YOLO is an owner\'s revocable choice, at every level', async () => {
 const page = (await read('docs/agents.html')).split('<h2 id="accountability">')[1]?.split('<h2 ')[0] ?? '';
 for (const level of ['novice', 'builder', 'engineer']) assert.ok(page.includes(`data-level="${level}"`), `no ${level} text`);
 const novice = page.split('<div class="doc-level" data-level="novice">')[1]?.split('<div class="doc-level"')[0] ?? '';
 assert.match(novice, /the agents don't start until you say so/);
 assert.match(novice, /So you, whose accounts the agents use, answer for what they do/);
 assert.match(novice, /It's off until you choose it/);
 assert.match(novice, /To turn it off, pick another level and save again/);
 assert.match(page, /it isn't legal advice/);
 assert.match(await read('docs/agents.md'), /## Who answers for your agents/);
});
test('v0.1.25 features are described in their docs sections at every level', async () => {
 // Each level's text in a section: every block whose data-level names that level.
 const sectionOf = async (file, id) => (await read(file)).split(`<h2 id="${id}">`)[1]?.split('<h2 ')[0] ?? '';
 const atLevel = async (file, id, level) => {
  const section = await sectionOf(file, id);
  return section.split('<div class="doc-level" data-level="').slice(1)
   .filter(block => block.split('"')[0].split(' ').includes(level))
   .join('\n');
 };
 const features = [
  ['docs/chat-and-board.html', 'inbox', 'Inbox cards', /opens as a card/, /<strong>Approve<\/strong>/, /<strong>Discuss<\/strong>/],
  ['docs/chat-and-board.html', 'inbox', 'the folded sidebar', /folds? (it )?to (its icons|a 56-pixel rail)/, /bell with its count/],
  ['docs/chat-and-board.html', 'board', 'the last-update filter', /<strong>Not updated in<\/strong>/, /[Ll]ast update/],
  ['docs/chat-and-board.html', 'project-facts', 'the project\'s Accountable person', /<strong>Accountable<\/strong>/, /Project details|accountable\.jsonl?/],
  ['docs/multiplayer.html', 'people', 'the person page', /their page|A person's page/, /what they shipped|tasks they shipped in the project/],
  ['docs/multiplayer.html', 'join-requests', 'requests to join', /<strong>Request to join<\/strong>|<code>shares\/&lt;id&gt;\/join<\/code>/, /<strong>Admit<\/strong>|<code>join_requests<\/code>/],
 ];
 // What only engineers are told.
 const engineerOnly = [['docs/chat-and-board.html', 'project-facts', /<code>accountable\.json<\/code>/], ['docs/multiplayer.html', 'join-requests', /<code>join_requests<\/code>/]];
 for (const [file, id, phrase] of engineerOnly) {
  const blocks = (await sectionOf(file, id)).split('<div class="doc-level" data-level="engineer">').slice(1).map(b => b.split('</div>')[0]).join('\n');
  assert.match(blocks, phrase, `${file}#${id}: no engineer-only text`);
 }
 for (const [file, id, what, ...phrases] of features) {
  for (const level of ['novice', 'builder', 'engineer']) {
   const text = await atLevel(file, id, level);
   for (const phrase of phrases) assert.match(text, phrase, `${file}#${id}: the ${level} text doesn't describe ${what}`);
  }
  assert.match(await sectionOf(file, id), /Added in v0\.1\.25/, `${file}#${id} doesn't say what v0.1.25 added`);
 }
 for (const file of ['docs/chat-and-board.md', 'llms-full.txt']) {
  assert.match(await read(file), /In progress, not updated in/, file);
  assert.match(await read(file), /What it needs from you/, file);
 }
 for (const file of ['docs/multiplayer.md', 'llms-full.txt']) assert.match(await read(file), /## Requests to join/, file);
});

test('the multiplayer docs give yoke.is as the default relay, and staging only for rooms made there', async () => {
 for (const file of ['docs/multiplayer.html', 'docs/multiplayer.md', 'llms-full.txt']) {
  const text = await read(file);
  assert.doesNotMatch(text, /default <code>https:\/\/relay-staging\.yoke\.is|default `https:\/\/relay-staging\.yoke\.is/, file);
  assert.match(text, /through a relay \(default (<code>|`)https:\/\/yoke\.is(<\/code>|`)/, file);
  assert.match(text, /made earlier on (<code>|`)https:\/\/relay-staging\.yoke\.is(<\/code>|`) stays there until the Owner presses <strong>Move sharing to the live server<\/strong>|made earlier on `https:\/\/relay-staging\.yoke\.is` stays there until the Owner presses \*\*Move sharing to the live server\*\*/, file);
 }
});

// Counting something new in the app starts with a word on the Worker's list, so a word new there needs its words here.
test('the privacy page names each feature the Worker takes from the Mac app, or the app does not send it', async () => {
 const levels = (await read('docs/privacy.html')).split('<h2 id="usage">')[1].split('<h2 ')[0].split('<div class="doc-level"');
 const [plain, engineer] = ['novice builder', 'engineer'].map(level => levels.find(part => part.startsWith(` data-level="${level}">`)));
 const said = {
  chat: 'Chat, ', board: 'Board, ', library: 'Library, ', memory: 'Memory, ', deploy: 'Ship, ', shipped: 'Use, ', inbox: 'Inbox, ', people: 'People and ', settings: 'and Settings',
  message_sent: 'sent a message', direct_message_sent: 'or a direct message', voice_used: 'used voice', sketch_attached: 'attached a sketch', screenshot_taken: 'took a screenshot', short_recorded: 'recorded a short',
  project_added: 'added a project', agent_added: 'added or retired an agent', agent_retired: 'added or retired an agent', autonomy_changed: "an agent's autonomy", job_changed: 'or a job', task_moved: 'moved or changed a task', task_changed: 'moved or changed a task',
  library_item_added: 'added to the Library', memory_saved: 'saved a memory', project_shared: 'shared a project', person_invited: 'invited someone or made an invite link', item_link_made: 'made a link to an item', preview_deployed: 'deployed a preview', page_made_public: 'made a page public', search: 'searched, ', inbox_item_answered: 'answered something in your Inbox', stop_used: 'resumed after stopping everything',
 };
 // A section of Settings is told of as one kind, not each by name.
 assert.match(plain, /how many times you opened each section of Settings/);
 assert.match(engineer, /<code>settings_<\/code> with a section's name/);
 const notSent = ['call', 'task_created'];
 assert.deepEqual(FEATURES.mac.filter(word => !word.startsWith('settings_') && !Object.hasOwn(said, word)).sort(), notSent);
 for (const [word, words] of Object.entries(said)) assert.ok(FEATURES.mac.includes(word) && plain.includes(words) && engineer.includes(`<code>${word}</code>`), word);
 // A new event or field fails here until the page has it.
 assert.deepEqual(Object.fromEntries(Object.entries(EVENTS.mac).map(([event, fields]) => [event, Object.keys(fields)])), {
  app_installed: [], app_first_counted: ['why'], app_launched: [], app_updated: ['from'],
  app_day: ['hours', 'projects', 'agents', 'people', 'agent_kinds', 'signed_in', 'voice', 'ai'],
  app_feature_used: ['feature', 'count'], app_problem: ['kind'],
  app_crash: ['kind', 'ended_app', 'main_thread', 'macos', 'model', 'build', 'stack', 'test'],
 });
 for (const event of ['app_installed', 'app_first_counted', 'app_launched', 'app_updated', 'app_day', 'app_feature_used', 'app_problem', 'app_crash', ...Object.keys(EVENTS.mac.app_crash)]) assert.ok(engineer.includes(`<code>${event}</code>`), event);
 for (const words of [/how many different hours that day you had Yoke in front/, /whether voice \(Speak or Push to talk\) is on/, /checking for an update yourself, restarting into one, a sign-in or a deploy failed: only that it failed, never the error/, /What you search for and what you answer are never sent/, /sent only by versions whose note names them/]) assert.match(plain, words);
 for (const words of [/<code>hours<\/code>, the number of clock hours/, /<code>voice<\/code>, whether Speak or Push to talk was on/, /<code>update_failed<\/code>, for a check you asked for or a restart into an update; <code>sign_in_failed<\/code> or <code>deploy_failed<\/code>, each at most once a day, without the error/, /come only from versions whose note names them/, /such as calls/]) assert.match(engineer, words);
});

test('the privacy page says what anonymous usage sends, at every level, and never that there is none', async () => {
 const page = await read('docs/privacy.html');
 const usage = page.split('<h2 id="usage">')[1]?.split('<h2 ')[0] ?? '';
 const tier = level => usage.split(new RegExp(`<div class="doc-level" data-level="${level}">`))[1]?.split('<div class="doc-level"')[0] ?? '';
 for (const words of [/It's on unless you turn it off/, /<strong>Show what was sent<\/strong> under <strong>Anonymous usage<\/strong>, in Settings or the menu at the bottom of the sidebar/, /Closing the note counts as <strong>OK<\/strong>/, /it has no Settings: choose <strong>Anonymous usage<\/strong> from the menu at the bottom of the sidebar/, /Before anything is counted, Yoke shows you a note that says what it sends/, /If you quit without answering, the note comes back the next time you open Yoke/, /<strong>Turn off<\/strong> beside <strong>OK<\/strong>/, /nothing is sent until the note has been up for 10 minutes/, /PostHog doesn't get your network address/, /a random id for this install/, /It never sends what you or your agents write/, /Settings → Anonymous usage/, /with the old id in it/, /In versions that have an <strong>Anonymous usage<\/strong> switch, Yoke for Mac shares anonymous usage/, /Earlier versions never send usage counts, and Yoke for iPhone doesn't send any yet/, /Memory, Ship, Use, Inbox/, /sharing started where Yoke was already in use/, /invited someone or made an invite link/]) assert.match(tier('novice builder'), words);
 for (const words of [/On by default, but nothing is counted until the note has been on screen \(again after each restart, until you answer it\)/, /closing it saves the same choice as <strong>OK<\/strong>/, /yoke\.is\/ph\/app/, /usage-sent\.jsonl/, /that file stays when you turn sharing off/, /Only in versions that have the <strong>Anonymous usage<\/strong> switch; earlier versions send none of this, and neither does Yoke for iPhone yet/, /<code>v: 1<\/code>, its format, and <code>source: mac<\/code>/, /<code>app_installed<\/code>, <code>app_first_counted<\/code>/, /<code>app_day<\/code>/, /<code>app_feature_used<\/code>/, /with no answer nothing is sent until it has been up 10 minutes/, /PostHog gets the Worker's address and not yours/, /stores only a salted hash of your address/, /Everything the app sends is listed here/, /refuses a whole batch if anything in it is off its list\. A batch it takes goes on to PostHog/]) assert.match(tier('engineer'), words);
 const local = page.split('<h2 id="local">')[1].split('<h2 ')[0];
 for (const words of [/In versions that have an <strong>Anonymous usage<\/strong> switch, Yoke counts which features you use unless you turn that off/, /you can turn usage counts off/, /<code>usage-sent\.jsonl<\/code>/]) assert.match(local, words);
 assert.match(page, /In versions that have an <strong>Anonymous usage<\/strong> switch, unless you turn it off: which features/);
 assert.match(page.split('<h2 id="network">')[1].split('<h2 ')[0], /Yoke's usage endpoint \(<code>yoke\.is\/ph\/app<\/code>\)/);
 for (const file of ['docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) assert.doesNotMatch(await read(file), /The app has no analytics|There's no analytics|us\.i\.posthog\.com\/batch|only if you share anonymous usage/, file);
});

test('the privacy page says what a crash report holds, and no longer that there are none', async () => {
 const page = await read('docs/privacy.html');
 const [plain, engineer] = page.split('<h2 id="usage">')[1].split('<h2 ')[0].split('data-level="engineer"');
 for (const words of [/In versions that have crash reports, Yoke for Mac also tells us when it crashes/, /with the same <strong>Anonymous usage<\/strong> switch/, /The day, the kind of crash, whether it closed Yoke/, /your Mac's model and chip/, /as a list of numbers/, /It doesn't hold the error's message, a file's name or place on your Mac, or anything you or your agents wrote/, /not together with the counts: each one is sent by itself, at a random time/, /a new random id, not the one your usage counts have\. PostHog does note when each report arrives, so we can't promise/, /Some problems send no report: when Yoke hangs, when you force it to quit, when the page inside its window crashes, or when the part of Yoke that runs your agents crashes/, /the note asks you once more, and no crash is recorded or sent until you answer/, /deletes anything not sent yet, crash reports too/]) assert.match(plain, words);
 for (const words of [/Crash reports come only from versions that have them, and follow the same switch and note/, /a new random UUID for every report, not the install's/, /sent at a random time, apart from the hourly counts and from other reports/, /Not covered: hangs, force quits, a crash of the web page inside the window, and the agents' node/, /A panic's message, file and line are never in it/]) assert.match(engineer, words);
 for (const kind of ['panic', 'segv', 'bus', 'ill', 'trap', 'fpe', 'abrt']) assert.ok(engineer.includes(`<code>${kind}</code>`), kind);
 assert.match(page.split('<h2 id="local">')[1].split('<h2 ')[0], /In versions that have crash reports, Yoke for Mac also sends a short report after it crashes or hits an error inside itself/);
 assert.match(page, /a short report after Yoke crashes or hits an error inside itself goes to the same places, by itself/);
 for (const file of ['docs/privacy.html', 'docs/privacy.md', 'llms-full.txt']) assert.doesNotMatch(await read(file), /no crash reporting|isn't connected to your usage counts|goes with the next hourly send/i, file);
});

test('the privacy page says how the hosted-page count uses an address, and which signals opt out', async () => {
 const [plain, engineer] = (await read('docs/privacy.html')).split('<h2 id="visits">')[1].split('data-level="engineer"');
 assert.match(plain, /The count uses your network address briefly, to limit requests and make the code, and leaves it out of what PostHog gets/);
 assert.match(engineer, /uses the IP address briefly, to limit requests and make that HMAC, and leaves it out of the event/);
 assert.match(engineer, /a request with <code>DNT: 1<\/code> or <code>Sec-GPC: 1<\/code> isn't counted/);
});

test('v0.1.59 is in the docs where a reader looks for it, and what it replaced is gone', async () => {
 const chat = await read('docs/chat-and-board.html');
 const section = (html, id) => html.split(`<h2 id="${id}">`)[1].split('<h2 ')[0];
 assert.match(section(chat, 'chat'), /Yoke answers you at once \(since v0\.1\.59\)[\s\S]*Search chats[\s\S]*Move to channel/);
 assert.match(section(chat, 'views'), /Several people[\s\S]*Jump queue/);
 assert.match(section(chat, 'library'), /Add files/);
 // What an instant reply sends, and to whom, is on the privacy page, with the way to end it.
 const network = section(await read('docs/privacy.html'), 'network');
 assert.match(network, /the messages you write go to Anthropic under your own Claude account/);
 assert.match(network, /turning off <strong>AI Enabled<\/strong> ends it/);
 // An agent's answer can repeat what an invited person wrote, so the page doesn't say their words stay out.
 assert.match(network, /but not that person's own messages\./);
 assert.doesNotMatch(network, /that person's own words/);
 // The app no longer offers a Front desk agent, and everyone let in has a Ship tab for the merge queue.
 for (const file of ['features.html', 'features.md', 'llms-full.txt']) assert.doesNotMatch(await read(file), /Front desk/, file);
 assert.doesNotMatch(chat, /no Ship, Use, People or Memory|send each link to one person/);
});

test('v0.1.60 is in the docs where a reader looks for it, and what it replaced is gone', async () => {
 const section = (html, id) => html.split(`<h2 id="${id}">`)[1].split('<h2 ')[0];
 const multiplayer = await read('docs/multiplayer.html');
 assert.match(section(multiplayer, 'join-requests'), /Since v0\.1\.60, what is written in the thread later shows[\s\S]*Nothing more is added once any of the thread is in a private channel/);
 assert.match(section(multiplayer, 'host'), /since v0\.1\.60 the form shows which account the agent will use/);
 assert.match(section(await read('docs/agents.html'), 'work-order'), /3 tries, or \$25 of its own model use/);
 assert.match(section(await read('docs/install.html'), 'first-launch'), /Press <strong>Log in<\/strong> beside <strong>Start a project<\/strong>/);
 assert.match(section(await read('docs/privacy.html'), 'network'), /The names go on to that agent's AI provider/);
 // Speak's mute button, its shortcut and its stored setting are gone from the app.
 assert.match(section(await read('docs/voice.html'), 'reply-audio'), /Read replies aloud in Speak/);
 assert.doesNotMatch(await read('docs/voice.html'), /replyMuted|click the speaker button/);
 assert.doesNotMatch(await read('docs/chat-and-board.html'), /Mute or unmute reply audio/);
});
