// Full-page screenshots via the Chrome DevTools Protocol (no npm deps; Node >= 22 for global WebSocket).
// Usage: node tools/shoot.mjs <url> <outDir>
// Starts headless Chrome itself; writes desktop-1440.png and mobile-390.png.
import { spawn } from "node:child_process";
import { writeFile, mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url = "http://127.0.0.1:8788/", outDir = "screenshots"] = process.argv.slice(2);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9333;
await mkdir(outDir, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "yoke-shoot-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cleanup = async () => {   // wait for Chrome to exit before deleting its profile dir
  const exited = new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once("exit", r)));
  chrome.kill(); await exited;
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
};
try {
let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch { await sleep(200); }
}
if (!target) throw new Error("Chrome exposed no page target on port " + port);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;

async function shot(width, mobile, file) {
  await send("Emulation.setDeviceMetricsOverride", { width, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile });
  await send("Page.navigate", { url });
  await sleep(2500);                       // load + the one-time hero animation (1.35s)
  const h = await evaluate("Math.ceil(document.documentElement.scrollHeight)");
  // Grow the viewport to the full page, then capture it (clip beyond the viewport captures from the wrong offset).
  await send("Emulation.setDeviceMetricsOverride", { width, height: h, deviceScaleFactor: 1, mobile });
  await sleep(300);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(join(outDir, file), Buffer.from(data, "base64"));
  console.log(`${file} ${width}x${h}`);
}

await send("Page.enable"); await send("Runtime.enable");
await shot(1440, false, "desktop-1440.png");
await shot(390, true, "mobile-390.png");
ws.close();
} finally { await cleanup(); }
