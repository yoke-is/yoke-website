// Run: node --test test/*.test.mjs. The one-time X sign-in script (tools/x-authorize.mjs) against a
// fake X: a real loopback callback server, a fake token endpoint and a fake users/me.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callbackServer, parseArgs, run } from "../tools/x-authorize.mjs";
import { AUTHORIZE_URL, ME_URL, TOKEN_URL, authorizeUrl, pkceChallenge } from "../src/x-oauth.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("x-authorize: PKCE S256 matches RFC 7636's example", async () => {
  assert.equal(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("x-authorize: the authorize URL asks for posting, reading and a refresh token", () => {
  const u = new URL(authorizeUrl({ clientId: "cid", redirectUri: "http://127.0.0.1:8789/callback", state: "st", challenge: "ch" }));
  assert.equal(`${u.origin}${u.pathname}`, AUTHORIZE_URL);
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    response_type: "code", client_id: "cid", redirect_uri: "http://127.0.0.1:8789/callback",
    scope: "tweet.read tweet.write users.read offline.access", state: "st", code_challenge: "ch", code_challenge_method: "S256",
  });
});

test("x-authorize: options", () => {
  assert.deepEqual(parseArgs([]), { port: 8789, expect: "yoke_software", out: null, timeout: 600000 });
  assert.deepEqual(parseArgs(["--port", "9000", "--expect", "@other", "--out", "f", "--timeout-seconds", "5"]), { port: 9000, expect: "other", out: "f", timeout: 5000 });
  assert.throws(() => parseArgs(["--token", "x"]), /unknown/);
  assert.throws(() => parseArgs(["--port"]), /incomplete/);
  assert.equal(parseArgs(["--timeout-seconds", "3600"]).timeout, 3600000);
  for (const v of ["0", "3601", "x"]) assert.throws(() => parseArgs(["--timeout-seconds", v]), /--timeout-seconds must be 1 to 3600/, v);
});

test("x-authorize: the callback server takes only a request with its state", async () => {
  const s = await callbackServer({ port: 0, state: "good" });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    assert.equal((await fetch(`${base}/other`)).status, 404);
    assert.equal((await fetch(`${base}/callback?state=bad&code=c1`)).status, 400);
    assert.equal((await fetch(`${base}/callback?state=good&code=c2`)).status, 200);
    assert.equal(await s.code, "c2");
  } finally { await s.close(); }
  const denied = await callbackServer({ port: 0, state: "s" });
  try {
    const answer = denied.code.catch((e) => e);
    await fetch(`http://127.0.0.1:${denied.port}/callback?state=s&error=access_denied`);
    assert.match((await answer).message, /X answered: access_denied/);
  } finally { await denied.close(); }
});

// Runs the script with a fake X; `browser` plays the user approving at the printed URL.
async function authorize({ account = "yoke_software", tokenAnswer, out }) {
  const lines = [];
  const seen = {};
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (url.startsWith("http://127.0.0.1")) return realFetch(url, init);
    if (url === TOKEN_URL) {
      seen.form = Object.fromEntries(new URLSearchParams(init.body));
      seen.authorization = init.headers.authorization;
      return tokenAnswer ?? Response.json({ access_token: "access-A", refresh_token: "refresh-A", expires_in: 7200 });
    }
    if (url === ME_URL) {
      seen.me = init.headers.authorization;
      return Response.json({ data: { id: "1", username: account } });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  const log = (line) => {
    lines.push(line);
    const link = line.match(/https:\/\/x\.com\/i\/oauth2\/authorize\?\S+/);
    if (link) {
      const q = new URL(link[0]).searchParams;
      seen.challenge = q.get("code_challenge");
      setTimeout(() => realFetch(`${q.get("redirect_uri")}?state=${q.get("state")}&code=the-code`), 10);
    }
  };
  const result = await run({ env: { X_CLIENT_ID: "cid", X_CLIENT_SECRET: "csecret" }, argv: ["--port", "0", "--out", out], log }).then(() => null, (e) => e);
  return { lines, seen, error: result };
}

test("x-authorize: trades the code (PKCE, Basic client auth), checks the account, writes the refresh token mode 600, prints no token", async () => {
  const dir = await mkdtemp(join(tmpdir(), "x-auth-"));
  try {
    const out = join(dir, "token");
    const { lines, seen, error } = await authorize({ out });
    assert.equal(error, null);
    assert.equal(seen.form.grant_type, "authorization_code");
    assert.equal(seen.form.code, "the-code");
    assert.equal(seen.form.client_id, "cid");
    assert.match(seen.form.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    assert.equal(await pkceChallenge(seen.form.code_verifier), seen.challenge, "the verifier matches the challenge sent to X");
    assert.equal(seen.authorization, `Basic ${btoa("cid:csecret")}`);
    assert.equal(seen.me, "Bearer access-A");
    assert.equal(await readFile(out, "utf8"), "refresh-A");
    assert.equal((await stat(out)).mode & 0o777, 0o600);
    assert.match(lines.at(-1), /Signed in as @yoke_software/);
    assert.doesNotMatch(lines.join("\n"), /access-A|refresh-A|csecret/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("x-authorize: the wrong account, a missing refresh token, or a refused code saves nothing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "x-auth-"));
  try {
    for (const [opts, why] of [
      [{ account: "someone_else" }, /signed in as @someone_else, not @yoke_software; nothing was saved/],
      [{ tokenAnswer: Response.json({ access_token: "a", expires_in: 7200 }) }, /no refresh token/],
      [{ tokenAnswer: Response.json({ error: "invalid_request", error_description: "secret stuff" }, { status: 400 }) }, /X token request failed: 400 invalid_request$/],
    ]) {
      const out = join(dir, "token");
      const { error } = await authorize({ ...opts, out });
      assert.match(error?.message ?? "", why);
      await assert.rejects(stat(out), /ENOENT/);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("x-authorize: gives up, freeing the port, when X never answers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "x-auth-"));
  try {
    const out = join(dir, "token");
    await assert.rejects(run({ env: { X_CLIENT_ID: "cid", X_CLIENT_SECRET: "cs" }, argv: ["--port", "0", "--out", out, "--timeout-seconds", "1"], log: () => {} }),
      /no answer from X within 1 seconds/);
    await assert.rejects(stat(out), /ENOENT/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("x-authorize: refuses to start without the app's client id and secret", async () => {
  await assert.rejects(run({ env: {}, argv: ["--port", "0"], log: () => {} }), /set X_CLIENT_ID and X_CLIENT_SECRET/);
});
