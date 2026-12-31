// Who may work on the blog: someone signed in to Yoke whose linked GitHub account can write to yoke-is/yoke
// right now. Every call asks GitHub again and keeps nothing, so taking away someone's access there takes it
// away here. A person is GitHub's numeric id, from the relay; a login can pass to someone else, so it is only
// looked up. Anything missing, odd or unanswered refuses.

import { accountLimit, signedIn } from "./identity.js";
import { json } from "./worker.js";

const REPO_OWNER = "yoke-is";
const REPO_NAME = "yoke";
const API = "https://api.github.com";
const TIMEOUT_MS = 5000;
// GitHub's base roles: `maintain` arrives as write and `triage` as read, and anyone at all reads a public repository.
const MAY_EDIT = new Set(["write", "admin"]);

const refuse = (status, error) => ({ error: json(status, { ok: false, error }) });

/**
 * The contributor making this request: { contributor: { githubId, login } }, or { error: Response }:
 * 401 sign_in_required, 403 github_not_linked or not_a_contributor, 429 rate_limited,
 * 503 not_configured (the GitHub App's secrets aren't set) or unavailable.
 */
export async function requireContributor(request, env) {
  const { signed, error } = await signedIn(request, env);
  if (error) return { error };
  const over = await accountLimit(env, signed, "ACCOUNT_RL", "contributor:");
  if (over) return { error: over };
  if (!appSettings(env)) return refuse(503, "not_configured");
  const account = await signedIn(request, env, { profile: true });
  if (account.error) return { error: account.error };
  if (!account.signed.github) return refuse(403, "github_not_linked");
  return checkContributor(env, account.signed.github);
}

/** Whether the GitHub account with this numeric id (a string) is a contributor now; answers as requireContributor does. */
export async function checkContributor(env, githubId) {
  const app = appSettings(env);
  if (!app) return refuse(503, "not_configured");
  if (typeof githubId !== "string" || !/^[1-9][0-9]*$/.test(githubId) || !Number.isSafeInteger(Number(githubId))) return refuse(403, "not_a_contributor");
  const isThem = (user) => typeof user?.id === "number" && String(user.id) === githubId;
  try {
    const { token } = await github(`/app/installations/${app.installation}/access_tokens`, await appToken(app), {
      method: "POST", body: JSON.stringify({ repositories: [REPO_NAME], permissions: { metadata: "read" } }),
    });
    if (typeof token !== "string" || !token) throw new Failed("no installation token");
    const user = await github(`/user/${githubId}`, token);
    if (!user) return refuse(403, "not_a_contributor"); // GitHub has no such account any more
    if (!isThem(user) || typeof user.login !== "string" || !user.login) throw new Failed("the account asked for wasn't the one answered");
    const access = await github(`/repos/${REPO_OWNER}/${REPO_NAME}/collaborators/${encodeURIComponent(user.login)}/permission`, token);
    if (!access) throw new Failed("no permission answer");
    // The login can change hands between the two reads, so the answer has to name the same account.
    if (!isThem(access.user) || !MAY_EDIT.has(access.permission)) return refuse(403, "not_a_contributor");
    return { contributor: { githubId, login: user.login } };
  } catch (err) {
    // GitHub's own message can name a person, and a key error could describe the key: neither is logged.
    console.error("contributor check failed:", err instanceof Failed ? err.message : err?.name ?? "error");
    return refuse(503, "unavailable");
  }
}

/** GET /api/blog/me: whether the signed-in person may work on the blog, and the GitHub login they are known by. */
export async function handleBlogMe(request, env) {
  if (request.method !== "GET") return json(405, { ok: false, error: "method_not_allowed" }, { allow: "GET" });
  const { contributor, error } = await requireContributor(request, env);
  return error ?? json(200, { ok: true, login: contributor.login });
}

/** An error whose message is this file's own words, safe to log. */
class Failed extends Error {}

/** The GitHub App's settings (wrangler.toml's list of secrets), or null unless all three are there. */
function appSettings(env) {
  const [id, installation] = [env.GITHUB_APP_ID, env.GITHUB_APP_INSTALLATION_ID].map((v) => String(v ?? "").trim());
  const key = String(env.GITHUB_APP_PRIVATE_KEY ?? "").trim();
  return id && /^\d+$/.test(installation) && key ? { id, installation, key } : null;
}

/** GitHub's answer as JSON, or null for a 404. A redirect (a renamed repository) isn't followed: it fails. */
async function github(path, token, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/vnd.github+json", "user-agent": "yoke.is-blog", authorization: `Bearer ${token}` },
  });
  if (res.status === 404 && !init.method) return null;
  if (!res.ok) throw new Failed(`GitHub answered ${res.status}`);
  const body = await res.json();
  if (!body) throw new Failed("GitHub answered with nothing");
  return body;
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text = (value) => new TextEncoder().encode(JSON.stringify(value));

/** The signed token that proves this is the App, good for a few minutes and only to ask for an installation token. */
async function appToken({ id, key }) {
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const signer = await crypto.subtle.importKey("pkcs8", pkcs8(key), algorithm, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  // A minute back, for a clock that runs behind GitHub's.
  const unsigned = `${base64url(text({ alg: "RS256", typ: "JWT" }))}.${base64url(text({ iat: now - 60, exp: now + 300, iss: id }))}`;
  return `${unsigned}.${base64url(new Uint8Array(await crypto.subtle.sign(algorithm.name, signer, new TextEncoder().encode(unsigned))))}`;
}

/** A PEM key's bytes as PKCS#8, the only form Web Crypto reads. GitHub gives an App's key as PKCS#1 ("RSA PRIVATE KEY"). */
function pkcs8(pem) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\\n|\s/g, "")), (c) => c.charCodeAt(0));
  if (!pem.includes("BEGIN RSA PRIVATE KEY")) return der;
  const tagged = (tag, ...parts) => {
    const body = parts.flatMap((p) => [...p]);
    const size = [];
    for (let n = body.length; n; n >>= 8) size.unshift(n & 255);
    return Uint8Array.from([tag, ...(body.length < 128 ? [body.length] : [128 | size.length, ...size]), ...body]);
  };
  const version = [2, 1, 0];
  const rsaEncryption = [0x30, 13, 6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 13, 1, 1, 1, 5, 0];
  return tagged(0x30, version, rsaEncryption, tagged(4, der));
}
