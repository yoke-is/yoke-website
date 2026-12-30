import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';

export const chromePath = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(existsSync);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function settledWithin(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise.then(() => true),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), ms); }),
    ]);
  } finally { clearTimeout(timer); }
}

// Ends what a test run leaves behind. The browser has its own process group, so a run that is killed,
// even by SIGKILL, would leave it running for days. This shell waits on a pipe from the run: a line
// means the browser is closed, and a pipe that closes without one means the run is gone. It starts
// before the profile and the browser, so a run killed between them is covered too. It finds the
// browser and its helpers by the profile's name, a new UUID that is in their arguments. That name
// reaches the shell in its environment: in its arguments, the shell would match itself. pkill reads
// a pattern, so the folder above, which can hold characters like +, isn't part of it.
const KEEPER = `read -r closed && exit
pkill -TERM -f "\${PROFILE##*/}"; sleep 1; while pkill -KILL -f "\${PROFILE##*/}"; do sleep 1; done; rm -rf "\${PROFILE:?}"`;
function keep(profile) {
  const keeper = spawn('/bin/sh', ['-c', KEEPER], {stdio: ['pipe', 'ignore', 'ignore'], detached: true, env: {...process.env, PROFILE: profile}});
  for (const part of [keeper, keeper.stdin]) { part.on('error', () => {}); part.unref(); }
  return () => keeper.stdin.end('closed\n');
}

/** Start one isolated browser; cold Linux initialization needs its own readiness budget. */
export async function launchChrome({executable = chromePath, timeoutMs = 20000, now = () => performance.now(), kill = process.kill} = {}) {
  const profile = join(tmpdir(), `yoke-site-chrome-${randomUUID()}`);
  const release = process.platform === 'win32' ? () => {} : keep(profile);
  await mkdir(profile, {mode: 0o700});
  const started = now();
  const browser = spawn(executable, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run',
    // A computer with a mouse, whatever this one has: CI's has none, so its Chrome says nothing hovers.
    '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
    'about:blank',
  ], {stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32'});
  let stderr = '', spawnError, closed = false, closing;
  browser.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
  browser.on('error', error => { spawnError = error; });
  const exited = new Promise(resolve => browser.once('close', () => { closed = true; resolve(); }));
  // 'exit' fires once Node has reaped the browser itself; 'close' also waits for its stderr.
  const reaped = new Promise(resolve => browser.once('exit', resolve));
  let leaderReaped = false;
  reaped.then(() => { leaderReaped = true; });
  const signal = async name => {
    if (!browser.pid || closed) return;
    try {
      if (process.platform === 'win32') browser.kill(name);
      else kill(-browser.pid, name);
    } catch (error) {
      if (error.code === 'ESRCH') return;
      // macOS answers EPERM for a group whose members have all exited but are not reaped yet: any
      // live member would have taken the signal. Wait for Node to reap the browser and signal again;
      // an EPERM once the browser is reaped means only another parent's zombies are left.
      if (error.code === 'EPERM' && process.platform === 'darwin') {
        if (leaderReaped) return;
        if (await settledWithin(reaped, 1500)) return signal(name);
      }
      throw error;
    }
  };
  const close = () => closing ??= (async () => {
    await signal('SIGTERM');
    if (!await settledWithin(exited, 500)) {
      await signal('SIGKILL');
      if (!await settledWithin(exited, 1500)) {
        // Nothing can ignore SIGKILL, but a busy machine can take seconds to act on it. A test that
        // got this far has checked its page, so a browser still not gone is reported, not thrown.
        if (!leaderReaped && !await settledWithin(reaped, 5000)) {
          console.warn(`Chrome ${browser.pid} was still running 7 seconds after it was told to quit`);
          browser.unref();
        }
        // A helper that left the browser's group can hold stderr open after the browser is gone.
        browser.stderr.destroy();
      }
    }
    // Until the browser is gone it can still write to its profile, so removing that may fail.
    await rm(profile, {recursive: true, force: true, maxRetries: 5, retryDelay: 100})
      .catch(error => { if (leaderReaped) throw error; });
    if (leaderReaped || !browser.pid) release();
  })();
  let lastIssue = 'DevToolsActivePort has not been written';
  const failure = reason => new Error(`${reason}; ${lastIssue}\n${stderr}`, spawnError ? {cause: spawnError} : undefined);
  try {
    const deadline = started + timeoutMs;
    while (now() < deadline) {
      if (spawnError) {
        await settledWithin(exited, 500);
        throw failure(`Chrome could not start: ${spawnError.message}`);
      }
      if (browser.exitCode !== null || browser.signalCode !== null) {
        await settledWithin(exited, 500);
        throw failure(`Chrome exited before DevTools readiness (code ${browser.exitCode}, signal ${browser.signalCode})`);
      }
      let port;
      try {
        const file = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
        const match = /^(\d+)\n\/devtools\/browser\/[^\s]+\s*$/.exec(file);
        if (match && Number(match[1]) > 0 && Number(match[1]) <= 65535) port = Number(match[1]);
        else lastIssue = 'DevToolsActivePort is incomplete';
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      if (port) {
        try {
          const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
            signal: AbortSignal.timeout(Math.max(1, Math.min(1000, Math.ceil(deadline - now())))),
          });
          if (!response.ok) throw new Error(`DevTools HTTP ${response.status}`);
          const target = (await response.json()).find(item => item.type === 'page' && item.webSocketDebuggerUrl);
          if (target) return {target, close, startupMs: Math.round(now() - started)};
          lastIssue = 'DevTools has not exposed its page target';
        } catch (error) { lastIssue = error.message; }
      }
      await sleep(50);
    }
    throw failure(`Chrome was not ready within ${timeoutMs}ms`);
  } catch (error) {
    try { await close(); }
    catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Chrome startup and cleanup failed'); }
    throw error;
  }
}
