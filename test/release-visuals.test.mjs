import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseMessage } from '../src/release-mail.js';
import { loadReleaseVisuals, stillImage, showsEveryPicture } from '../src/release-visuals.js';
const source = 'a'.repeat(40);
const image = (name) => ({src:`/release-visuals/${source}/${name}.png`,alt:'A <still> & scene',width:640,height:360});
const visuals = {tag:'v1.2.3',source,sections:[{key:'agents',title:'Agents & chat',banner:image('banner-agents'),bullets:[{text:'Rename <agents> safely',demo:{id:'rename',...image('demo-rename')}},{text:'No demo here',demo:null}]}]};
const entry = {slug:'one',title:'Fallback title',summary:'Summary',bullets:['A detail']};

test('release email shows each still the full width of the column above its item, no section drawing, and plain text', () => {
  const mail = releaseMessage({tag:'v1.2.3'},[entry],'a'.repeat(64),visuals);
  assert.match(mail.html, /Agents &amp; chat/);
  assert.doesNotMatch(mail.html, /banner-/);
  assert.match(mail.html, /demo-rename\.png"[^>]* width="592" height="333"[^>]*><\/a>Rename &lt;agents&gt; safely<\/div>/);
  assert.match(mail.html, /href="https:\/\/yoke.is\/changelog#v1.2.3"><img/);
  assert.match(mail.html, /Rename &lt;agents&gt; safely/);
  assert.match(mail.html, /alt="A &lt;still&gt; &amp; scene"/);
  assert.doesNotMatch(mail.html, /<script|<style|<svg|<iframe|animation/i);
  assert.match(mail.text, /Agents & chat\n- Rename <agents> safely\n- No demo here/);
  assert.match(mail.text, /unsubscribe/);
  assert.equal(mail.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click');
});
test('unexported releases keep ordinary entry cards and no broken image placeholders', async () => {
  const env = {ASSETS:{fetch:async () => new Response('missing',{status:404})}};
  assert.equal(await loadReleaseVisuals(env,'v1.2.3'),null);
  const mail=releaseMessage({tag:'v1.2.3'},[entry],'a'.repeat(64));
  assert.match(mail.html,/Fallback title/);
  assert.doesNotMatch(mail.html,/<img/);
});
test('release asset loader reads only the matching tag and images stay within the immutable PNG export', async () => {
  const env={ASSETS:{fetch:async (request)=>{assert.equal(new URL(request.url).pathname,'/release-visuals/v1.2.3.json');return Response.json(visuals)}}};
  assert.deepEqual(await loadReleaseVisuals(env,'v1.2.3'),visuals);
  assert.equal(await loadReleaseVisuals(env,'../../other'),null);
  assert.equal(await loadReleaseVisuals({ASSETS:{fetch:async()=>Response.json({...visuals,tag:'v9.9.9'})}},'v1.2.3'),null);
  for(const src of ['https://elsewhere.test/x.png','javascript:alert(1)','/release-visuals/../secret.png']) assert.equal(stillImage({...image('demo-rename'),src}),null);
});

test('an export with no section keys, as the app now draws them, keeps its pictures in email, and so does every published one', async () => {
  const {readFile,readdir}=await import('node:fs/promises');
  const load=(data)=>loadReleaseVisuals({ASSETS:{fetch:async()=>Response.json(data)}},data.tag);
  const keyless={...visuals,sections:visuals.sections.map(({key,banner,...rest})=>rest)};
  assert.match(releaseMessage({tag:'v1.2.3'},[entry],'a'.repeat(64),await load(keyless)).html,/demo-rename\.png/);
  const dir=new URL('../public/release-visuals/',import.meta.url);
  const published=(await readdir(dir)).filter((f)=>f.endsWith('.json'));
  assert.ok(published.length>=7);
  for(const f of published) assert.ok(showsEveryPicture(JSON.parse(await readFile(new URL(f,dir),'utf8')),f.slice(0,-5)),f);
  const unshowable=structuredClone(keyless);unshowable.sections[0].bullets[0].demo.src='/elsewhere.png';
  assert.equal(showsEveryPicture(keyless,'v1.2.3'),true);
  assert.equal(showsEveryPicture(unshowable,'v1.2.3'),false,'the exporter stops at a picture email would leave out');
  const rest=releaseMessage({tag:'v1.2.3'},[entry],'a'.repeat(64),await load(unshowable)).html;
  assert.match(rest,/Rename &lt;agents&gt; safely/,'email keeps the notes');
  assert.doesNotMatch(rest,/elsewhere/);
});

test('committed export keeps the release bullets separate from the scenes and contains PNGs for all 13 demos', async () => {
  const {readFile,readdir}=await import('node:fs/promises');
  const data=JSON.parse(await readFile(new URL('../public/release-visuals/v0.1.10.json',import.meta.url),'utf8'));
  assert.equal(data.sections.length,8);
  const bullets=data.sections.flatMap(s=>s.bullets);
  assert.equal(bullets.filter(b=>b.demo).length,13);
  assert.ok(bullets.every(b=>!/^eng[123]/.test(b.text)), 'scene rows must not turn into release bullets');
  const dir=new URL(`../public/release-visuals/${data.source}/`,import.meta.url);
  const files=await readdir(dir);
  assert.equal(files.filter(f=>f.startsWith('demo-')).length,13);
  for(const bullet of bullets.filter(b=>b.demo)) {
    assert.ok(stillImage(bullet.demo));
    const png=await readFile(new URL(`../public${bullet.demo.src}`,import.meta.url));
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),bullet.demo.width*2);
    assert.equal(png.readUInt32BE(20),bullet.demo.height*2);
  }
});

test('stills: only demo PNGs, never a section drawing', () => {
  assert.ok(stillImage(image('demo-rename')));
  assert.equal(stillImage(image('banner-agents')),null);
  assert.equal(stillImage({...image('demo-rename'),src:`/release-visuals/${source}/banner-agents.jpg`}),null);
  assert.equal(stillImage({...image('demo-rename'),src:`/release-visuals/${source}/demo-rename.jpg`}),null);
});

test('v0.1.28 export: every marked bullet has its capture still, and the email shows those and no drawing', async () => {
  const {readFile}=await import('node:fs/promises');
  const data=JSON.parse(await readFile(new URL('../public/release-visuals/v0.1.28.json',import.meta.url),'utf8'));
  assert.deepEqual(data.sections.flatMap(s=>s.bullets).filter(b=>b.demo).map(b=>b.demo.id),
    ['guest-channels','private-channels','channel-agents','mention-menu','board-facets','connect-linear','autonomy-from-settings','local-web']);
  for(const section of data.sections){
    for(const bullet of section.bullets.filter(b=>b.demo)){
      assert.ok(stillImage(bullet.demo),bullet.demo.id);
      const png=await readFile(new URL(`../public${bullet.demo.src}`,import.meta.url));
      assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(16),bullet.demo.width*2);
    }
  }
  const mail=releaseMessage({tag:'v0.1.28'},[],'a'.repeat(64),data);
  assert.equal(mail.html.match(/<img /g).length,8);
  assert.equal((mail.html.match(/<img src="https:\/\/yoke\.is\/release-visuals\/[a-f0-9]{40}\/demo-[a-z-]+\.png"/g)||[]).length,8);
  // Emails sent before drawings went still load them from here.
  const {access}=await import('node:fs/promises');
  for(const section of data.sections) await access(new URL(`../public${section.banner.src}`,import.meta.url));
  assert.match(mail.text,/Chat and task details\n- /);
});

test('release delivery sends the exported content through a fake sender and freezes it for retries', async () => {
  const {d1}=await import('./d1.mjs');
  const {sendReleases}=await import('../src/release-mail.js');
  const env={DB:d1(['0002_releases_cache.sql','0006_changelog_entries.sql','0007_changelog_subscribers.sql','0009_signup_release_mail.sql','0010_blog_mail.sql']),RELEASE_MAIL_ENABLED:'true',RESEND_API_KEY:'fake-only',ASSETS:{fetch:async()=>Response.json(visuals)}};
  env.DB.db.prepare("INSERT INTO release_mail_activation VALUES (1, '2026-01-01T00:00:00.000Z')").run();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email,token,status,created_at,confirmed_at,ip_hash) VALUES ('fake@example.com',?,'confirmed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','fake')").run('a'.repeat(64));
  env.DB.db.prepare('INSERT INTO releases_cache VALUES (1,?,?)').run(JSON.stringify([{tag:'v1.2.3',published:new Date(Date.now()-30*60000).toISOString()}]),new Date().toISOString());
  const realFetch=globalThis.fetch;
  const sent=[];
  globalThis.fetch=async(url,init)=>{assert.equal(String(url),'https://api.resend.com/emails');sent.push(JSON.parse(init.body));return Response.json({id:'fake'})};
  try {
    assert.equal((await sendReleases(env)).sent,1);
    assert.match(sent[0].html,/demo-rename\.png/);
    assert.match(sent[0].text,/Rename <agents> safely/);
    const frozen=JSON.parse(env.DB.db.prepare('SELECT message FROM release_mail').get().message);
    assert.equal(frozen.html,sent[0].html);
    await sendReleases(env);
    assert.equal(sent.length,1);
  }finally{globalThis.fetch=realFetch;env.DB.db.close();}
});

test('a just-published release waits for missing visuals before freezing an ordinary fallback', async () => {
  const {d1}=await import('./d1.mjs');
  const {sendReleases}=await import('../src/release-mail.js');
  const now=Date.now();
  const at=(minutes)=>new Date(now-minutes*60000).toISOString();
  const env={DB:d1(['0002_releases_cache.sql','0006_changelog_entries.sql','0007_changelog_subscribers.sql','0009_signup_release_mail.sql','0010_blog_mail.sql']),RELEASE_MAIL_ENABLED:'true',RESEND_API_KEY:'fake-only',ASSETS:{fetch:async()=>new Response('missing',{status:404})}};
  env.DB.db.prepare("INSERT INTO release_mail_activation VALUES (1, '2026-01-01T00:00:00.000Z')").run();
  env.DB.db.prepare("INSERT INTO changelog_subscribers (email,token,status,created_at,confirmed_at,ip_hash) VALUES ('fake@example.com',?,'confirmed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','fake')").run('a'.repeat(64));
  env.DB.db.prepare("INSERT INTO changelog_entries (sha,slug,shipped_at,title,summary,bullets,change_type,categories,created_at) VALUES (?,'new-entry',?,'A change','Summary','[]','feature','[]',?)").run(source,at(150),at(150));
  env.DB.db.prepare('INSERT INTO releases_cache VALUES (1,?,?)').run(JSON.stringify([{tag:'v1.2.3',published:at(30)}]),at(30));
  const realFetch=globalThis.fetch;const sent=[];
  globalThis.fetch=async(url,init)=>{assert.equal(String(url),'https://api.resend.com/emails');sent.push(JSON.parse(init.body));return Response.json({id:'fake'})};
  try {
    await sendReleases(env);
    assert.equal(sent.length,0,'wait for a visuals deployment inside the grace period');
    assert.equal(env.DB.db.prepare('SELECT count(*) n FROM release_mail').get().n,0,'do not freeze fallback yet');
    env.DB.db.prepare('UPDATE releases_cache SET json=?').run(JSON.stringify([{tag:'v1.2.3',published:at(120)}]));
    await sendReleases(env);
    assert.equal(sent.length,1,'after the grace period ordinary release mail still goes out');
    assert.match(sent[0].html,/A change/);
  } finally {globalThis.fetch=realFetch;env.DB.db.close();}
});
