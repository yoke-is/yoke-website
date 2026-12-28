#!/usr/bin/env node
// Adds, lists or removes a member of the customer success group (src/support.js) through the admin API.
//
//   node tools/cs-member.mjs list
//   node tools/cs-member.mjs add EMAIL "NAME"   # the account whose verified address EMAIL is; they must have signed in once
//   node tools/cs-member.mjs remove HANDLE
//
// Reads ADMIN_TOKEN (the site's admin bearer) and, for add, CLERK_SECRET_KEY (the live Clerk instance's
// secret key, used here only to find the account's user id) from the environment; prints neither.
// SITE (default https://yoke.is) and ISSUER (default https://clerk.yoke.is) name another deployment.

const SITE = process.env.SITE || "https://yoke.is";
const ISSUER = process.env.ISSUER || "https://clerk.yoke.is";
const CLERK_API = process.env.CLERK_API_URL || "https://api.clerk.com";

function need(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  // Sent in a header, and fetch quotes a malformed one, secret and all, in its error.
  if (!/^[\x21-\x7e]+$/.test(value)) throw new Error(`${name} has a space, a line break or another character it can't have`);
  return value;
}

async function admin(path, init = {}) {
  const res = await fetch(`${SITE}/api/admin/cs-members${path}`, {
    ...init, headers: { authorization: `Bearer ${need("ADMIN_TOKEN")}`, "content-type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`the site answered ${res.status} ${body.error ?? ""}`.trim());
  return body;
}

/** The Clerk user id whose verified address is `email`, or an error when there is none or more than one. */
export async function userFor(email, { fetchImpl = fetch, secret = need("CLERK_SECRET_KEY") } = {}) {
  const url = new URL("/v1/users", CLERK_API);
  url.searchParams.append("email_address", email);
  const res = await fetchImpl(url, { headers: { authorization: `Bearer ${secret}` }, redirect: "manual" });
  if (!res.ok) throw new Error(`Clerk answered ${res.status}`);
  const want = email.trim().toLowerCase();
  const users = (await res.json()).filter((u) => (u.email_addresses ?? [])
    .some((e) => e.email_address?.toLowerCase() === want && e.verification?.status === "verified"));
  if (users.length !== 1) throw new Error(users.length ? "more than one account has that address" : "no account has verified that address");
  return users[0].id;
}

async function main([command, ...args]) {
  if (command === "list") {
    for (const m of (await admin("")).members) console.log(`${m.handle}  ${m.name}  (added ${m.added_at})`);
  } else if (command === "add" && args.length === 2) {
    const user = await userFor(args[0]);
    const { handle } = await admin("", { method: "POST", body: JSON.stringify({ issuer: ISSUER, user, name: args[1] }) });
    console.log(`added ${handle}`);
  } else if (command === "remove" && args.length === 1) {
    await admin(`/${encodeURIComponent(args[0])}`, { method: "DELETE" });
    console.log(`removed ${args[0]}`);
  } else {
    console.error('usage: cs-member.mjs list | add EMAIL "NAME" | remove HANDLE');
    process.exit(2);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(`cs-member: ${err.message}`);
    process.exit(1);
  });
}
