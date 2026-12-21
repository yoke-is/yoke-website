#!/usr/bin/env node
// One-time sign-in that lets the yoke-site Worker post to X as @yoke_software (OAuth 2.0 with PKCE).
// Run it on a computer whose browser is signed in to X as that account:
//
//   X_CLIENT_ID=... X_CLIENT_SECRET=... node tools/x-authorize.mjs [--out FILE] [--port 8789] [--expect yoke_software]
//     [--timeout-seconds 600]
//
// It prints an authorize URL; open it and approve. X sends the browser back to
// http://127.0.0.1:<port>/callback, where this script listens (the X app must list that exact URL
// under its User authentication settings). The script trades the code for tokens, checks that the
// account is @<expect>, and hands the refresh token to `npx wrangler@4 secret put X_REFRESH_TOKEN` on
// stdin (wrangler needs CLOUDFLARE_API_TOKEN), or with --out writes it to a new file, mode 600. It
// never prints a token. Running it again replaces the Worker's token: the Worker notices the new
// secret and starts over from it (src/changelog-x.js accessToken).
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ME_URL, authorizeUrl, pkceChallenge, randomToken, tokenRequest } from "../src/x-oauth.js";

export function parseArgs(argv) {
  const opts = { port: 8789, expect: "yoke_software", out: null, timeout: 10 * 60 * 1000 };
  for (let i = 0; i < argv.length; i++) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === "--port" && /^\d+$/.test(value ?? "")) opts.port = Number(value);
    else if (flag === "--expect" && value) opts.expect = value.replace(/^@/, "");
    else if (flag === "--out" && value) opts.out = value;
    else if (flag === "--timeout-seconds") {
      if (!/^\d+$/.test(value ?? "") || Number(value) < 1 || Number(value) > 3600) throw new Error("--timeout-seconds must be 1 to 3600");
      opts.timeout = Number(value) * 1000;
    }
    else throw new Error(`unknown or incomplete option: ${flag}`);
    i++;
  }
  return opts;
}

// Listens on 127.0.0.1 for X's redirect; `code` settles with the authorization code once a request
// carries the expected state, or fails on X's error answer. Other requests get a 404.
export function callbackServer({ port, state }) {
  let settle;
  const code = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname !== "/callback") { res.writeHead(404).end(); return; }
    const reply = (status, text) => res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text);
    if (url.searchParams.get("state") !== state) { reply(400, "This sign-in link is stale. Start again from the script."); return; }
    const error = url.searchParams.get("error");
    if (error) { reply(400, "X did not authorize the app. You can close this tab."); settle.reject(new Error(`X answered: ${error.replace(/[^\w.-]/g, "").slice(0, 60)}`)); return; }
    const c = url.searchParams.get("code");
    if (!c) { reply(400, "No code in X's answer."); return; }
    reply(200, "Signed in. You can close this tab and go back to the terminal.");
    settle.resolve(c);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve({ port: server.address().port, code, close: () => new Promise((r) => server.close(r)) }));
  });
}

async function accountName(accessToken) {
  const res = await fetch(ME_URL, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.data?.username !== "string") throw new Error(`couldn't read the signed-in account: ${res.status}`);
  return body.data.username;
}

function toWrangler(token) {
  return new Promise((resolve, reject) => {
    const child = spawn("npx", ["wrangler@4", "secret", "put", "X_REFRESH_TOKEN"], { stdio: ["pipe", "inherit", "inherit"], cwd: new URL("..", import.meta.url) });
    child.on("error", reject);
    child.on("exit", (status) => (status === 0 ? resolve() : reject(new Error(`wrangler secret put exited with ${status}`))));
    child.stdin.end(token);
  });
}

export async function run({ env = process.env, argv = process.argv.slice(2), log = console.log } = {}) {
  const opts = parseArgs(argv);
  const clientId = env.X_CLIENT_ID, clientSecret = env.X_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("set X_CLIENT_ID and X_CLIENT_SECRET (the X app's OAuth 2.0 client id and secret)");
  const state = randomToken(16), verifier = randomToken(48);
  const server = await callbackServer({ port: opts.port, state });
  const redirectUri = `http://127.0.0.1:${server.port}/callback`;
  try {
    log(`Open this URL in a browser signed in to X as @${opts.expect}, and approve:\n\n${authorizeUrl({ clientId, redirectUri, state, challenge: await pkceChallenge(verifier) })}\n`);
    log(`Waiting for X to send the browser back to ${redirectUri} ...`);
    let timer;
    const code = await Promise.race([server.code, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer from X within ${opts.timeout / 1000} seconds; run the script again`)), opts.timeout);
    })]).finally(() => clearTimeout(timer));
    const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier }, { clientId, clientSecret });
    if (!t.refreshToken) throw new Error("X returned no refresh token; the app must request offline.access");
    const name = await accountName(t.accessToken);
    if (name.toLowerCase() !== opts.expect.toLowerCase()) throw new Error(`signed in as @${name}, not @${opts.expect}; nothing was saved`);
    if (opts.out) await writeFile(opts.out, t.refreshToken, { mode: 0o600, flag: "wx" });
    else await toWrangler(t.refreshToken);
    log(`Signed in as @${name}. The refresh token was ${opts.out ? `written to ${opts.out}` : "saved as the Worker secret X_REFRESH_TOKEN"}.`);
  } finally {
    await server.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run().catch((err) => { console.error(`x-authorize: ${err.message}`); process.exit(1); });
}
