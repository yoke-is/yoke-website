#!/usr/bin/env node
// One-time sign-in that lets the yoke-site Worker post to Yoke's LinkedIn page. Run it on a computer
// whose browser is signed in to LinkedIn as an admin of the page:
//
//   LINKEDIN_CLIENT_ID=... LINKEDIN_CLIENT_SECRET=... node tools/linkedin-authorize.mjs [--out FILE] [--port 8790]
//     [--timeout-seconds 600]
//
// It prints an authorize URL; open it and approve. LinkedIn sends the browser back to
// http://127.0.0.1:<port>/callback, where this script listens (the LinkedIn app must list that exact
// URL as an authorized redirect). The script trades the code for tokens and hands the refresh token to
// `npx wrangler@4 secret put LINKEDIN_REFRESH_TOKEN` on stdin (wrangler needs CLOUDFLARE_API_TOKEN), or
// with --out writes it to a new file, mode 600. It never prints a token. LinkedIn gives refresh tokens
// only to apps it has approved for them; without one the script says so and saves nothing. The token
// lasts a year: run the script again before then.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { AUTHORIZE_URL, SCOPES, tokenRequest } from "../src/changelog-linkedin.js";
import { randomToken } from "../src/x-oauth.js";

export function parseArgs(argv) {
  const opts = { port: 8790, out: null, timeout: 10 * 60 * 1000 };
  for (let i = 0; i < argv.length; i++) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === "--port" && /^\d+$/.test(value ?? "")) opts.port = Number(value);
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

export const authorizeUrl = ({ clientId, redirectUri, state }) =>
  `${AUTHORIZE_URL}?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, state, scope: SCOPES.join(" ") })}`;

// Listens on 127.0.0.1 for LinkedIn's redirect; `code` settles with the authorization code once a
// request carries the expected state, or fails on LinkedIn's error answer. Other requests get a 404.
export function callbackServer({ port, state }) {
  let settle;
  const code = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname !== "/callback") { res.writeHead(404).end(); return; }
    const reply = (status, text) => res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text);
    if (url.searchParams.get("state") !== state) { reply(400, "This sign-in link is stale. Start again from the script."); return; }
    const error = url.searchParams.get("error");
    if (error) { reply(400, "LinkedIn did not authorize the app. You can close this tab."); settle.reject(new Error(`LinkedIn answered: ${error.replace(/[^\w.-]/g, "").slice(0, 60)}`)); return; }
    const c = url.searchParams.get("code");
    if (!c) { reply(400, "No code in LinkedIn's answer."); return; }
    reply(200, "Signed in. You can close this tab and go back to the terminal.");
    settle.resolve(c);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve({ port: server.address().port, code, close: () => new Promise((r) => server.close(r)) }));
  });
}

function toWrangler(token) {
  return new Promise((resolve, reject) => {
    const child = spawn("npx", ["wrangler@4", "secret", "put", "LINKEDIN_REFRESH_TOKEN"], { stdio: ["pipe", "inherit", "inherit"], cwd: new URL("..", import.meta.url) });
    child.on("error", reject);
    child.on("exit", (status) => (status === 0 ? resolve() : reject(new Error(`wrangler secret put exited with ${status}`))));
    child.stdin.end(token);
  });
}

export async function run({ env = process.env, argv = process.argv.slice(2), log = console.log, save = toWrangler } = {}) {
  const opts = parseArgs(argv);
  const clientId = env.LINKEDIN_CLIENT_ID, clientSecret = env.LINKEDIN_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET (the LinkedIn app's client id and secret)");
  const state = randomToken(16);
  const server = await callbackServer({ port: opts.port, state });
  const redirectUri = `http://127.0.0.1:${server.port}/callback`;
  try {
    log(`Open this URL in a browser signed in to LinkedIn as an admin of Yoke's page, and approve:\n\n${authorizeUrl({ clientId, redirectUri, state })}\n`);
    log(`Waiting for LinkedIn to send the browser back to ${redirectUri} ...`);
    let timer;
    const code = await Promise.race([server.code, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer from LinkedIn within ${opts.timeout / 1000} seconds; run the script again`)), opts.timeout);
    })]).finally(() => clearTimeout(timer));
    const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri }, { clientId, clientSecret });
    if (!t.refreshToken) throw new Error("LinkedIn returned no refresh token: the app needs LinkedIn's approval for refresh tokens; nothing was saved");
    if (opts.out) await writeFile(opts.out, t.refreshToken, { mode: 0o600, flag: "wx" });
    else await save(t.refreshToken);
    log(`Signed in. The refresh token was ${opts.out ? `written to ${opts.out}` : "saved as the Worker secret LINKEDIN_REFRESH_TOKEN"}.`);
  } finally {
    await server.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run().catch((err) => { console.error(`linkedin-authorize: ${err.message}`); process.exit(1); });
}
