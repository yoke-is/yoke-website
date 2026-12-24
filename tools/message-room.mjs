#!/usr/bin/env node
// Lists the accounts whose messages to the customer success group take the most room, or deletes an
// account's messages to make some, through the admin API (src/support-dm.js handleAdminMessages).
//
//   node tools/message-room.mjs list
//   node tools/message-room.mjs remove USER... --yes   # USER: the account's id, as list prints it
//
// remove deletes every conversation each account started, support's answers too, for good. The account can
// write again, its limits begun afresh: to stop it, ban it in Clerk first. list shows no message, only names and counts.
// Reads ADMIN_TOKEN (the site's admin bearer) from the environment and never prints it.
// SITE (default https://yoke.is) and ISSUER (default https://clerk.yoke.is) name another deployment.

const SITE = process.env.SITE || "https://yoke.is";
const ISSUER = process.env.ISSUER || "https://clerk.yoke.is";
const size = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

async function admin(init = {}) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) throw new Error("ADMIN_TOKEN is not set");
  // fetch would name the header, token and all, in its error.
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error("ADMIN_TOKEN has a space, a line break or another character a token can't have");
  const res = await fetch(`${SITE}/api/admin/messages`, {
    ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`the site answered ${res.status} ${body.error ?? ""}`.trim());
  if (body.ok !== true) throw new Error(`${SITE} didn't answer as the site does`);
  return body;
}

async function main([command, ...args]) {
  const users = args.filter((a) => a !== "--yes");
  if (command === "list" && !args.length) {
    const { bytes, limit, accounts, more } = await admin();
    console.log(`${size(bytes)} of ${size(limit)} used`);
    for (const a of accounts) {
      console.log(`${a.user}  ${size(a.bytes)}  ${a.messages} written, ${a.answers} answered, ${a.conversations} conversation(s), newest ${a.newest}  ${a.name}${a.issuer === ISSUER ? "" : `  (ISSUER=${a.issuer})`}`);
    }
    if (more) console.log(`Only the ${accounts.length} largest accounts are listed.`);
  } else if (command === "remove" && users.length && users.every((u) => /^user_\w+$/.test(u))) {
    if (users.length === args.length) throw new Error(`this deletes every conversation started by ${users.join(", ")}, for good. Run it again with --yes to do it`);
    for (const [i, user] of users.entries()) {
      const r = await admin({ method: "DELETE", body: JSON.stringify({ issuer: ISSUER, user }) }).catch((err) => {
        const rest = users.slice(i + 1);
        throw new Error(`${user}: ${err.message}${rest.length ? `. Not tried: ${rest.join(", ")}` : ""}`);
      });
      console.log(`${user}: deleted ${r.messages} message(s), ${size(r.bytes)}, and ${r.conversations} conversation(s)${r.kept ? `; kept the empty record of ${r.kept} where the account is blocked` : ""}`);
    }
  } else {
    console.error("usage: message-room.mjs list | remove USER... --yes");
    process.exit(2);
  }
}

main(process.argv.slice(2)).catch((err) => {
  console.error(`message-room: ${err.message}`);
  process.exit(1);
});
