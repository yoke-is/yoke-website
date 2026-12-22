// Who is signed in: the relay's sign-in check, reached through a service binding (wrangler.toml IDENTITY,
// the relay's Identity entrypoint), so yoke.is has one check and no Clerk settings of its own. The token
// comes only from the Authorization header, never a cookie, so another site can't send it for someone.

import { json } from "./worker.js";

export const SITE_ORIGIN = "https://yoke.is";

/** The issuers whose accounts this site trusts with access (wrangler.toml TRUSTED_ISSUERS), with no
 *  trailing slash. A development Clerk instance verifies test addresses without sending mail, so its
 *  sign-ins never count here. */
export function trustedIssuers(env) {
  return String(env.TRUSTED_ISSUERS || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
}

const bearer = (request) => /^Bearer (\S+)$/.exec(request.headers.get("authorization") || "")?.[1] ?? null;

/**
 * The signed-in account: { signed: { issuer, user, emails?, email?, name? } }, or { error: Response }.
 * With profile, also the addresses Clerk verified and the name. A sign-in from an issuer not in
 * TRUSTED_ISSUERS is refused like no sign-in.
 */
export async function signedIn(request, env, { profile = false } = {}) {
  const token = bearer(request);
  if (!token) return { error: json(401, { ok: false, error: "sign_in_required" }) };
  if (!env.IDENTITY) return { error: json(503, { ok: false, error: "unavailable" }) };
  let answer;
  try {
    answer = await env.IDENTITY.whoami(token, { origin: SITE_ORIGIN, profile });
  } catch (err) {
    console.error("identity check failed", err?.name ?? "error");
    return { error: json(503, { ok: false, error: "unavailable" }) };
  }
  if (answer?.ok !== true) {
    return { error: answer?.error === "unavailable" ? json(503, { ok: false, error: "unavailable" }) : json(401, { ok: false, error: "sign_in_required" }) };
  }
  const issuer = String(answer.signed.issuer || "").replace(/\/+$/, "");
  if (!trustedIssuers(env).includes(issuer) || !/^user_\w+$/.test(answer.signed.user || "")) {
    return { error: json(401, { ok: false, error: "sign_in_required" }) };
  }
  return { signed: { ...answer.signed, issuer } };
}

/** Whether the request carries a sign-in at all (it may still be refused). */
export const hasBearer = (request) => bearer(request) !== null;
