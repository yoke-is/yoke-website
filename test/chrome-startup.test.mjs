import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {chmod, mkdir, mkdtemp, writeFile, readFile, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {launchChrome} from './chrome.mjs';

async function fixture(source) {
  const dir = await mkdtemp(join(tmpdir(), 'yoke-startup-fixture-'));
  const executable = join(dir, 'chrome');
  await writeFile(executable, `#!/usr/bin/env node\n${source}\n`, {mode: 0o755});
  return {dir, executable};
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// How long a fixture may take to start on a loaded Mac: only a ceiling, since each wait ends as soon
// as the fixture is up. A test's own timeout leaves room for it and the cleanup.
const START_MS = 20000, TEST_MS = 30000;

// Advance startup time independently of CI load; the endpoint becomes ready after the old cap.
test('a cold browser page can become ready after ten seconds', {timeout: TEST_MS}, async () => {
  let elapsed = 0, requests = 0, chrome;
  const server = createServer((req, res) => {
    requests++;
    res.setHeader('Content-Type', 'application/json');
    if (requests === 1) { elapsed = 11000; res.end('[]'); }
    else res.end(JSON.stringify([{type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/page/fixture'}]));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const f = await fixture(`const fs=require('node:fs');const p=process.argv.find(a=>a.startsWith('--user-data-dir=')).slice(16);fs.writeFileSync(p+'/DevToolsActivePort',${JSON.stringify(String(server.address().port)+'\n/devtools/browser/00000000-0000-0000-0000-000000000001')});setInterval(()=>{},100);`);
  const watchdog = setTimeout(() => {elapsed = 21000;}, START_MS);
  try {
    chrome = await launchChrome({executable: f.executable, now: () => elapsed});
    assert.equal(chrome.startupMs, 11000);
    assert.equal(requests, 2, 'waits for the page, not just the port file');
    assert.equal(chrome.target.type, 'page');
  } finally {
    clearTimeout(watchdog);
    try { await chrome?.close(); }
    finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(f.dir, {recursive: true, force: true}); }
  }
});

test('a Chrome crash reports its exit code and drained stderr', {timeout: TEST_MS}, async () => {
  const f = await fixture("process.stderr.write('fixture browser cannot start\\n');process.exit(23);");
  try {
    await assert.rejects(launchChrome({executable: f.executable}), error => {
      assert.match(error.message, /code 23/);
      assert.match(error.message, /fixture browser cannot start/);
      return true;
    });
  } finally { await rm(f.dir, {recursive: true, force: true}); }
});

test('a timed-out Chrome that ignores SIGTERM is killed and its profile removed', {timeout: TEST_MS}, async () => {
  let elapsed = 0, child;
  const f = await fixture("const fs=require('node:fs');process.on('SIGTERM',()=>{});fs.writeFileSync(process.argv[1]+'.json',JSON.stringify({pid:process.pid,profile:process.argv.find(a=>a.startsWith('--user-data-dir=')).slice(16)}));process.stderr.write('stubborn fixture ready\\n');setInterval(()=>{},100);");
  const pending = launchChrome({executable: f.executable, timeoutMs: 500, now: () => elapsed});
  const rejected = assert.rejects(pending, /Chrome was not ready within 500ms/);
  try {
    // Install the fixture's signal handler before starting its timeout, regardless of machine speed.
    const deadline = Date.now() + START_MS;
    while (!child && Date.now() < deadline) {
      try { child = JSON.parse(await readFile(f.executable + '.json', 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; await sleep(10); }
    }
    assert.ok(child, 'fixture installed its SIGTERM handler');
    elapsed = 501;
    await rejected;
    assert.throws(() => process.kill(child.pid, 0), {code: 'ESRCH'});
    await assert.rejects(stat(child.profile), {code: 'ENOENT'});
  } finally {
    elapsed = 501;
    try { await rejected; }
    finally {
      if (child) {
        try { process.kill(child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
        await rm(child.profile, {recursive: true, force: true});
      }
      await rm(f.dir, {recursive: true, force: true});
    }
  }
});

// A busy runner can take seconds to finish off a killed browser. Nothing on the page is wrong then, so
// closing waits, and a browser that still hasn't gone is reported without failing the test.
for (const [name, lateBy, warned] of [
  ['a browser that takes three seconds to die is waited for', 3000, 0],
  ['a browser that never dies is reported, not thrown', Infinity, 1],
]) test(name, {timeout: TEST_MS, skip: process.platform === 'win32'}, async t => {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify([{type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/page/fixture'}]));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const f = await fixture(`const fs=require('node:fs');const p=process.argv.find(a=>a.startsWith('--user-data-dir=')).slice(16);${lateBy === Infinity ? "fs.mkdirSync(p+'/busy');fs.writeFileSync(p+'/busy/file','');fs.chmodSync(p+'/busy',0o500);" : ''}fs.writeFileSync(process.argv[1]+'.profile',p);fs.writeFileSync(p+'/DevToolsActivePort',${JSON.stringify(String(server.address().port)+'\n/devtools/browser/00000000-0000-0000-0000-000000000001')});setInterval(()=>{},100);`);
  const warn = t.mock.method(console, 'warn', () => {});
  let group, profile, late;
  // Stands in for a system slow to act on the signal: SIGTERM is lost, and SIGKILL lands late or never.
  const kill = (pid, signal) => { group = pid; if (signal === 'SIGKILL' && lateBy !== Infinity) late ??= setTimeout(() => process.kill(pid, signal), lateBy); };
  try {
    const chrome = await launchChrome({executable: f.executable, kill});
    profile = await readFile(f.executable + '.profile', 'utf8');
    await chrome.close();
    assert.equal(warn.mock.callCount(), warned);
    if (warned) {
      assert.match(warn.mock.calls[0].arguments[0], new RegExp(`Chrome ${-group} was still running`));
      // Its profile holds a folder that can't be emptied, as one still being written to might.
      assert.ok(await stat(join(profile, 'busy', 'file')));
    } else {
      assert.throws(() => process.kill(-group, 0), {code: 'ESRCH'});
      await assert.rejects(stat(profile), {code: 'ENOENT'});
    }
  } finally {
    clearTimeout(late);
    if (group) { try { process.kill(group, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
    if (profile) {
      await chmod(join(profile, 'busy'), 0o700).catch(() => {});
      await rm(profile, {recursive: true, force: true, maxRetries: 5});
    }
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(f.dir, {recursive: true, force: true});
  }
});

// macOS answers EPERM, not ESRCH, when every member of a process group has exited but Node has not
// reaped it yet, which a loaded event loop makes likely. Hold the loop so the browser stays a zombie.
// Only macOS reaches the EPERM path; Linux signals a zombie group without error.
test('closing a browser that already exited but is not yet reaped succeeds', {timeout: 10000, skip: process.platform === 'win32'}, async () => {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify([{type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/page/fixture'}]));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const f = await fixture(`const fs=require('node:fs');const p=process.argv.find(a=>a.startsWith('--user-data-dir=')).slice(16);fs.writeFileSync(process.argv[1]+'.pid',String(process.pid));fs.writeFileSync(p+'/DevToolsActivePort',${JSON.stringify(String(server.address().port)+'\n/devtools/browser/00000000-0000-0000-0000-000000000001')});setInterval(()=>{},100);`);
  let chrome;
  try {
    chrome = await launchChrome({executable: f.executable});
    const pid = Number(await readFile(f.executable + '.pid', 'utf8'));
    process.kill(pid, 'SIGKILL');
    const deadline = Date.now() + 5000, pause = new Int32Array(new SharedArrayBuffer(4));
    // Synchronous on purpose: a turn of the event loop would let Node reap the browser.
    while (!/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], {encoding: 'utf8'}))) {
      assert.ok(Date.now() < deadline, 'the browser became a zombie');
      Atomics.wait(pause, 0, 0, 20);
    }
    await chrome.close();
    assert.throws(() => process.kill(pid, 0), {code: 'ESRCH'});
  } finally {
    await chrome?.close().catch(() => {});
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(f.dir, {recursive: true, force: true});
  }
});

// A browser helper can outlive the browser outside its process group while still holding stderr,
// leaving only an unreaped zombie in the group: macOS then answers EPERM to signals sent to it.
test('closing a browser whose group holds only a zombie and whose stderr outlives it succeeds', {timeout: 10000, skip: process.platform === 'win32'}, async () => {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify([{type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/page/fixture'}]));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  // The helper forks a child that exits at once and is never reaped, then leaves the group,
  // keeps the inherited stderr open and sleeps. Its pid file appears whole, by rename.
  const helper = `my $z = fork; exit 0 unless $z; setpgrp(0, 0); open my $f, '>', "$ARGV[0].tmp"; print $f "$$"; close $f; rename "$ARGV[0].tmp", $ARGV[0]; sleep 60;`;
  const f = await fixture(`const fs=require('node:fs');const {spawn}=require('node:child_process');const p=process.argv.find(a=>a.startsWith('--user-data-dir=')).slice(16);spawn('perl',['-e',${JSON.stringify(helper)},process.argv[1]+'.helper'],{stdio:['ignore','ignore','inherit']});const wait=()=>fs.existsSync(process.argv[1]+'.helper')?fs.writeFileSync(p+'/DevToolsActivePort',${JSON.stringify(String(server.address().port)+'\n/devtools/browser/00000000-0000-0000-0000-000000000001')}):setTimeout(wait,10);wait();setInterval(()=>{},100);`);
  let chrome, helperPid;
  try {
    chrome = await launchChrome({executable: f.executable});
    helperPid = Number(await readFile(f.executable + '.helper', 'utf8'));
    assert.ok(helperPid > 0, 'the helper started');
    await chrome.close();
  } finally {
    helperPid ||= Number(await readFile(f.executable + '.helper', 'utf8').catch(() => 0));
    if (helperPid) { try { process.kill(helperPid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
    await chrome?.close().catch(() => {});
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(f.dir, {recursive: true, force: true});
  }
});

// SIGKILL gives the run no chance to clean up, so nothing inside it can be what ends the browser.
// The last two runs kill themselves at the first moment each thing exists, having noted what it is.
const DIE = "process.kill(process.pid, 'SIGKILL'); while (true);";
for (const [name, setup, now] of [
  ['once its browser is up', '', ''],
  ['as soon as its profile exists', '', `now: () => { fs.writeFileSync(noted, JSON.stringify({profile: process.env.TMPDIR + '/' + fs.readdirSync(process.env.TMPDIR)[0]})); ${DIE} }`],
  ['as soon as its browser is started', `const real = child.spawn; child.spawn = (file, args, options) => { const made = real(file, args, options); if (file !== executable) return made; fs.writeFileSync(noted, JSON.stringify({pid: made.pid, profile: args.find(a => a.startsWith('--user-data-dir=')).slice(16)})); ${DIE} }; syncBuiltinESMExports();`, ''],
]) test(`a test run killed ${name} leaves no browser and no profile behind`, {timeout: 60000, skip: process.platform === 'win32'}, async () => {
  const f = await fixture("const fs=require('node:fs');process.on('SIGTERM',()=>{});fs.writeFileSync(process.argv[1]+'.tmp',JSON.stringify({pid:process.pid,profile:process.argv.find(a=>a.startsWith('--user-data-dir=')).slice(16)}));fs.renameSync(process.argv[1]+'.tmp',process.argv[1]+'.json');setInterval(()=>{},100);");
  const temp = join(f.dir, 'a+(b');  // characters that mean something in a pattern
  await mkdir(temp);
  const run = spawn(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; import child from 'node:child_process'; import {syncBuiltinESMExports} from 'node:module';
    const executable = ${JSON.stringify(f.executable)}, noted = executable + '.json'; ${setup}
    const {launchChrome} = await import(${JSON.stringify(new URL('./chrome.mjs', import.meta.url).href)}); await launchChrome({executable, timeoutMs: 600000, ${now}});`], {stdio: 'ignore', env: {...process.env, TMPDIR: temp}});
  const until = async (done, what) => {
    const deadline = Date.now() + 20000;
    while (!await done()) { assert.ok(Date.now() < deadline, what); await sleep(50); }
  };
  let child;
  try {
    await until(async () => child = await readFile(f.executable + '.json', 'utf8').then(JSON.parse).catch(() => null), 'the browser started');
    run.kill('SIGKILL');
    if (child.pid) await until(() => { try { process.kill(child.pid, 0); } catch (error) { return error.code === 'ESRCH'; } }, 'the browser ended');
    await until(() => stat(child.profile).then(() => false, error => error.code === 'ENOENT'), 'its profile was removed');
  } finally {
    run.kill('SIGKILL');
    if (child) {
      try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      await rm(child.profile, {recursive: true, force: true});
    }
    await rm(f.dir, {recursive: true, force: true});
  }
});
