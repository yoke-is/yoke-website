// The customer success group (src/support.js), who is signed in (src/identity.js) and tickets made
// signed in (src/tickets.js). Real SQLite with the real migrations; the relay's Identity entrypoint is a
// fake that answers for a few fixed tokens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { SHARE } from "../src/tickets.js";

const LIVE = "https://clerk.yoke.is";
const ADMIN = "a".repeat(48);

// What the relay says each token is. tok-dev is the same user id on a development instance.
const ACCOUNTS = {
  "tok-ada": { issuer: LIVE, user: "user_ada", emails: ["ada@example.com", "ada@work.example"], email: "ada@example.com", name: "Ada" },
  "tok-bob": { issuer: `${LIVE}/`, user: "user_bob", emails: [], email: "", name: "Bob" },
  "tok-dev": { issuer: "https://dev.clerk.accounts.dev", user: "user_ada", emails: ["ada+clerk_test@example.com"], email: "ada+clerk_test@example.com", name: "Ada" },
};

function d1() {
  const db = new DatabaseSync(":memory:");
  for (const m of ["0003_tickets.sql", "0004_ticket_purge.sql", "0013_tickets_ip.sql", "0014_cs_members.sql", "0015_tickets_account.sql", "0017_ticket_message_author.sql", "0019_ticket_handled_to.sql", "0021_ticket_storage.sql"]) {
    db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  }
  const exec = (sql, args) => (/RETURNING|^\s*SELECT/i.test(sql)
    ? { results: db.prepare(sql).all(...args), meta: { changes: 0 } }
    : { results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } });
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => exec(sql, args),
    run: async () => exec(sql, args),
  });
  return {
    db, prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try { const out = stmts.map((s) => exec(s.sql, s.args)); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; }
    },
  };
}

function setup({ identity = true } = {}) {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, ...JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: `mail-${sent.length}` }), { status: 200 });
  };
  const asked = [];
  const IDENTITY = {
    async whoami(token, options) {
      asked.push({ token, options });
      if (token === "tok-down") return { ok: false, error: "unavailable" };
      if (token === "tok-throws") throw new Error("binding failed");
      const a = ACCOUNTS[token];
      if (!a) return { ok: false, error: "signed_out" };
      const { emails, email, name, ...base } = a;
      return { ok: true, signed: options?.profile ? a : base };
    },
  };
  const env = {
    DB: d1(), IP_SALT: "salt", RESEND_API_KEY: "re_test", ADMIN_TOKEN: ADMIN, SUPPORT_NOTIFY: "ops@example.com",
    TRUSTED_ISSUERS: LIVE, TICKETS_RL: { limit: async () => ({ success: true }) },
    ...(identity && { IDENTITY }),
  };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const req = async (path, { method = "GET", body, token, headers = {} } = {}) => {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`, {
      method,
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...(token && { authorization: `Bearer ${token}` }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), env, ctx);
    await Promise.all(pending.splice(0));
    return { status: res.status, body: await res.json() };
  };
  const admin = (path, opts = {}) => req(path, { ...opts, token: ADMIN });
  return { env, sent, asked, req, admin };
}

const addAda = (admin) => admin("/api/admin/cs-members", { method: "POST", body: { issuer: LIVE, user: "user_ada", name: "Ada" } });

test("the group's lists need a sign-in the relay vouches for", async () => {
  const { req, asked } = setup();
  for (const path of ["/api/support/me", "/api/support/team"]) {
    assert.deepEqual(await req(path), { status: 401, body: { ok: false, error: "sign_in_required" } });
    assert.deepEqual(await req(path, { token: "tok-nobody" }), { status: 401, body: { ok: false, error: "sign_in_required" } });
    assert.deepEqual(await req(path, { token: "tok-down" }), { status: 503, body: { ok: false, error: "unavailable" } });
    assert.deepEqual(await req(path, { token: "tok-throws" }), { status: 503, body: { ok: false, error: "unavailable" } });
    // A development instance verifies addresses without mail: its sign-ins count for nothing here.
    assert.deepEqual(await req(path, { token: "tok-dev" }), { status: 401, body: { ok: false, error: "sign_in_required" } });
    // A cookie is never read as a sign-in.
    assert.equal((await req(path, { headers: { cookie: "__session=tok-ada" } })).status, 401);
  }
  // The check is asked for yoke.is's own browser sessions only.
  assert.deepEqual(asked[0], { token: "tok-nobody", options: { origin: "https://yoke.is", profile: false } });
  const bare = setup({ identity: false });
  assert.deepEqual(await bare.req("/api/support/team", { token: "tok-ada" }), { status: 503, body: { ok: false, error: "unavailable" } });
});

test("an admin adds a member, who then counts as one, and is listed by handle and name only", async () => {
  const { req, admin } = setup();
  assert.deepEqual(await req("/api/support/me", { token: "tok-ada" }), { status: 200, body: { ok: true, member: false } });
  const added = await addAda(admin);
  assert.equal(added.status, 200);
  assert.match(added.body.handle, /^cs_[0-9a-f]{16}$/);
  const { handle } = added.body;
  assert.deepEqual(await req("/api/support/me", { token: "tok-ada" }), { status: 200, body: { ok: true, member: true, handle, name: "Ada" } });
  assert.deepEqual(await req("/api/support/me", { token: "tok-bob" }), { status: 200, body: { ok: true, member: false } });
  // Anyone signed in can find the group to @mention it, and sees no account id or issuer.
  assert.deepEqual(await req("/api/support/team", { token: "tok-bob" }), { status: 200, body: { ok: true, members: [{ handle, name: "Ada" }] } });
  // The same user id on another instance is someone else.
  assert.equal((await req("/api/support/me", { token: "tok-dev" })).status, 401);
  // Adding the account again renames it and keeps its handle.
  assert.deepEqual(await admin("/api/admin/cs-members", { method: "POST", body: { issuer: `${LIVE}/`, user: "user_ada", name: "Ada L" } }), { status: 200, body: { ok: true, handle } });
  const listed = await admin("/api/admin/cs-members");
  assert.equal(listed.body.members.length, 1);
  assert.equal(listed.body.members[0].name, "Ada L");
  assert.equal(listed.body.members[0].user_id, "user_ada");
  assert.deepEqual(await admin(`/api/admin/cs-members/${handle}`, { method: "DELETE" }), { status: 200, body: { ok: true } });
  assert.deepEqual(await req("/api/support/me", { token: "tok-ada" }), { status: 200, body: { ok: true, member: false } });
  assert.equal((await admin(`/api/admin/cs-members/${handle}`, { method: "DELETE" })).status, 404);
});

test("no one but the admin token changes the group, members included", async () => {
  const { req, admin, env } = setup();
  const { handle } = (await addAda(admin)).body;
  for (const token of ["tok-ada", "tok-bob", undefined]) {
    assert.deepEqual(await req("/api/admin/cs-members", { method: "POST", token, body: { issuer: LIVE, user: "user_bob", name: "Bob" } }), { status: 401, body: { ok: false, error: "unauthorized" } });
    assert.equal((await req(`/api/admin/cs-members/${handle}`, { method: "DELETE", token })).status, 401);
    assert.equal((await req("/api/admin/cs-members", { token })).status, 401);
  }
  assert.equal((await req("/api/support/team", { method: "POST", token: "tok-ada" })).status, 405);
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM cs_members").get().n, 1);
  // The admin can only add a real account on a trusted instance.
  for (const [body, error] of [
    [{ issuer: "https://dev.clerk.accounts.dev", user: "user_bob", name: "Bob" }, "untrusted_issuer"],
    [{ user: "user_bob", name: "Bob" }, "untrusted_issuer"],
    [{ issuer: LIVE, user: "bob@example.com", name: "Bob" }, "invalid_user"],
    [{ issuer: LIVE, user: "user_bob", name: "" }, "invalid_name"],
    [{ issuer: LIVE, user: "user_bob", name: "B".repeat(41) }, "invalid_name"],
    [{ issuer: LIVE, user: "user_bob", name: "Bob\u202e" }, "invalid_name"],
  ]) assert.deepEqual(await admin("/api/admin/cs-members", { method: "POST", body }), { status: 400, body: { ok: false, error } });
  delete env.ADMIN_TOKEN;
  assert.equal((await admin("/api/admin/cs-members")).status, 503);
});

const ticket = { email: "typed@example.net", subject: "Crash on open", message: "It crashed.", source: "app" };

test("a ticket made signed in has a number, belongs to the account and mails its verified address", async () => {
  const { req, env, sent, asked } = setup();
  const made = await req("/api/tickets", { method: "POST", token: "tok-ada", body: ticket });
  assert.equal(made.status, 200);
  assert.equal(made.body.number, 1);
  assert.deepEqual(asked.at(-1).options, { origin: "https://yoke.is", profile: true });
  assert.deepEqual({ ...env.DB.db.prepare("SELECT email, user_id, issuer FROM tickets WHERE id = 1").get() },
    { email: "ada@example.com", user_id: "user_ada", issuer: LIVE });
  assert.deepEqual(sent.map((m) => m.to), [["ops@example.com"], ["ada@example.com"]]);
  // Signed out works as before, with a number and no account.
  const out = await req("/api/tickets", { method: "POST", body: ticket });
  assert.equal(out.body.number, 2);
  assert.deepEqual({ ...env.DB.db.prepare("SELECT email, user_id, issuer FROM tickets WHERE id = 2").get() },
    { email: "typed@example.net", user_id: null, issuer: null });
  // An account with no verified address keeps the account and the typed address; the issuer is stored without its slash.
  await req("/api/tickets", { method: "POST", token: "tok-bob", body: ticket });
  assert.deepEqual({ ...env.DB.db.prepare("SELECT email, user_id, issuer FROM tickets WHERE id = 3").get() },
    { email: "typed@example.net", user_id: "user_bob", issuer: LIVE });
});

test("an account's tickets take their own share, apart from its address and from other accounts", async () => {
  const { env, req } = setup();
  env.TRUSTED_ISSUERS = `${LIVE},${ACCOUNTS["tok-dev"].issuer}`;
  const [db, real] = [env.DB.db, console.error];
  const post = async (token) => (await req("/api/tickets", { method: "POST", token, body: { email: "a@b.co", subject: "s", message: "m" } })).status;
  const use = (id, bytes) => db.prepare("UPDATE tickets SET diagnostics = zeroblob(?1) WHERE id = ?2").run(bytes, id);
  console.error = () => {};
  try {
    assert.equal(await post("tok-ada"), 200);
    use(1, SHARE.all);
    // All from one address: only the account that used its share is refused, not the same user id elsewhere.
    assert.deepEqual([await post("tok-ada"), await post("tok-bob"), await post("tok-dev"), await post()], [503, 200, 200, 200]);
    const ada = db.prepare("SELECT token FROM tickets WHERE id = 1").get().token;
    const reply = (token) => req("/api/tickets/thread", { method: "POST", headers: { "x-ticket-token": token }, body: { message: "x" } });
    assert.equal((await reply(ada)).status, 503);
    // The address's own share, made signed out, doesn't hold back an account on it.
    use(1, 0);
    use(db.prepare("SELECT id FROM tickets WHERE user_id IS NULL").get().id, SHARE.all);
    assert.deepEqual([await post(), await post("tok-ada"), (await reply(ada)).status], [503, 200, 200]);
  } finally { console.error = real; }
});

test("a sign-in that fails makes no ticket", async () => {
  const { req, env } = setup();
  assert.deepEqual(await req("/api/tickets", { method: "POST", token: "tok-nobody", body: ticket }), { status: 401, body: { ok: false, error: "sign_in_required" } });
  assert.deepEqual(await req("/api/tickets", { method: "POST", token: "tok-dev", body: ticket }), { status: 401, body: { ok: false, error: "sign_in_required" } });
  assert.deepEqual(await req("/api/tickets", { method: "POST", token: "tok-down", body: ticket }), { status: 503, body: { ok: false, error: "unavailable" } });
  assert.equal(env.DB.db.prepare("SELECT count(*) AS n FROM tickets").get().n, 0);
});

test("the admin tool adds only the one account that verified the address", async () => {
  const { userFor } = await import("../tools/cs-member.mjs");
  const users = [
    { id: "user_ada", email_addresses: [{ email_address: "Ada@Example.com", verification: { status: "verified" } }] },
    { id: "user_eve", email_addresses: [{ email_address: "ada@example.com", verification: { status: "unverified" } }] },
  ];
  const seen = [];
  const fetchImpl = async (url, init) => (seen.push({ url: String(url), auth: init.headers.authorization, redirect: init.redirect }), Response.json(users));
  assert.equal(await userFor("ada@example.com", { fetchImpl, secret: "sk_x" }), "user_ada");
  assert.deepEqual(seen[0], { url: "https://api.clerk.com/v1/users?email_address=ada%40example.com", auth: "Bearer sk_x", redirect: "manual" });
  users.pop();
  users.push({ id: "user_twin", email_addresses: [{ email_address: "ada@example.com", verification: { status: "verified" } }] });
  await assert.rejects(userFor("ada@example.com", { fetchImpl, secret: "sk_x" }), /more than one/);
  await assert.rejects(userFor("nobody@example.com", { fetchImpl, secret: "sk_x" }), /no account/);
  await assert.rejects(userFor("ada@example.com", { fetchImpl: async () => new Response("", { status: 500 }), secret: "sk_x" }), /Clerk answered 500/);
});
