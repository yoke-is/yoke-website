// OAuth 2.0 user context for posting to X as @yoke_software: the X app's client id and secret,
// and a refresh token from a one-time authorization (tools/x-authorize.mjs). X rotates refresh
// tokens: every refresh returns a new one and the old one stops working, so whoever refreshes must
// save the new one. Shared by the Worker (src/changelog-x.js) and the authorize script. Nothing here
// logs or returns a token in an error message: errors carry the HTTP status and X's error code only.

export const AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";
export const TOKEN_URL = "https://api.x.com/2/oauth2/token";
export const ME_URL = "https://api.x.com/2/users/me";
export const SCOPES = ["tweet.read", "tweet.write", "users.read", "offline.access"];

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
// RFC 7636 S256: base64url(SHA-256(verifier)).
export const pkceChallenge = async (verifier) =>
  b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
export const sha256Hex = async (s) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

export function authorizeUrl({ clientId, redirectUri, state, challenge }) {
  const q = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: SCOPES.join(" "),
    state, code_challenge: challenge, code_challenge_method: "S256",
  });
  return `${AUTHORIZE_URL}?${q}`;
}

export class TokenError extends Error {
  constructor(status, code) {
    super(`X token request failed: ${status}${code ? ` ${code}` : ""}`);
    this.status = status;
    this.code = code;
  }
}

// A confidential client authenticates with HTTP Basic (RFC 6749 2.3.1: id and secret form-encoded first).
const basic = (id, secret) => `Basic ${btoa(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`)}`;

// POST to X's token endpoint: { grant_type: "authorization_code", code, redirect_uri, code_verifier }
// or { grant_type: "refresh_token", refresh_token }.
export async function tokenRequest(params, { clientId, clientSecret }) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { authorization: basic(clientId, clientSecret), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: clientId }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.access_token !== "string") {
    throw new TokenError(res.status, typeof body?.error === "string" ? body.error.replace(/[^\w.-]/g, "").slice(0, 60) : "");
  }
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
    expiresIn: Number(body.expires_in) > 0 ? Number(body.expires_in) : 7200,
  };
}
