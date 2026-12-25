import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchChrome} from './chrome.mjs';
export {chromePath} from './chrome.mjs';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// `handler`, if given, answers requests for paths that aren't files in public/: a Request in, a Response out, as a Worker's fetch.
export async function withBrowser(run, handler = () => new Response(null, {status: 404})) {
  const pub = fileURLToPath(new URL('../public/', import.meta.url));
  const server = createServer(async (req, res) => {
    const name = new URL(req.url, 'http://local').pathname;
    // As Cloudflare's static assets do, /features serves features.html, and /handbook/ its folder's index.html.
    // Cloudflare redirects /handbook there; here it serves the same page.
    const page = resolve(pub, `.${name.replace(/(?<=.)\/$/, '')}.html`);
    const path = extname(name) ? resolve(pub, '.' + name) : name !== '/' && existsSync(page) ? page : resolve(pub, `.${name}/index.html`);
    try {
      if (!path.startsWith(pub)) throw new Error('outside public');
      const body = await readFile(path);
      const mime = {'.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.mjs':'application/javascript', '.svg':'image/svg+xml'};
      res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
      res.end(body);
    } catch {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
      const answer = await (async () => handler(new Request(new URL(req.url, origin), {method: req.method, headers: req.headers, body})))()
        .catch(error => new Response(String(error?.stack), {status: 500}));
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      res.end(Buffer.from(await answer.arrayBuffer()));
    }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let ws, chrome;
  try {
    chrome = await launchChrome();
    ws = new WebSocket(chrome.target.webSocketDebuggerUrl);
    await new Promise((r,j) => {ws.addEventListener('open',r,{once:true}); ws.addEventListener('error',j,{once:true});});
    let id = 0; const pending = new Map(); const errors = []; const navigations = [];
    ws.addEventListener('message', ({data}) => {
      const msg = JSON.parse(data);
      if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
      // Main-frame URLs as they commit; an error page carries the URL it failed on as unreachableUrl.
      if (msg.method === 'Page.frameNavigated' && !msg.params.frame.parentId) navigations.push(msg.params.frame.unreachableUrl || msg.params.frame.url);
      const p = pending.get(msg.id);
      if (p) {pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);}
    });
    const send = (method, params={}) => new Promise((resolve,reject) => {
      const n=++id;
      const timer=setTimeout(() => {pending.delete(n); reject(new Error(`CDP timed out: ${method}`));},5000);
      pending.set(n,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
      ws.send(JSON.stringify({id:n,method,params}));
    });
    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    // Presses Tab (Shift+Tab when `back`) `times` times. For each element focused: its text, its left and right
    // edges within its nearest ancestor that scrolls sideways, that row's width, and whether more lies each way.
    const tab = async (times, {back = false} = {}) => {
      const stops = [];
      for (let i = 0; i < times; i++) {
        for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:back ? 8 : 0});
        stops.push(await evaluate(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => {
          const el = document.activeElement; let row = el.parentElement;
          while (row && !(row.scrollWidth > row.clientWidth && /auto|scroll/.test(getComputedStyle(row).overflowX))) row = row.parentElement;
          if (!row) return { text: el.textContent.trim() };
          const at = el.getBoundingClientRect(), from = row.getBoundingClientRect().left + row.clientLeft;
          return { text: el.textContent.trim(), left: at.left - from, right: at.right - from, width: row.clientWidth,
            before: row.scrollLeft > 1, after: row.scrollLeft + row.clientWidth < row.scrollWidth - 1 };
        })`));
      }
      return stops;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await run({origin, send, evaluate, errors, navigations, sleep, tab});
  } finally {
    ws?.close();
    try { await chrome?.close(); }
    finally { server.closeAllConnections(); await new Promise(r => server.close(r)); }
  }
}
