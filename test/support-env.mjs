// A site Worker environment for the customer success group's tests: real SQLite with the real
// migrations, a fake of the relay's Identity entrypoint, and a mail recorder.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";

export const LIVE = "https://clerk.yoke.is";
export const ADMIN = "a".repeat(48);
const ACCOUNTS = {
  // `emails`: the addresses Clerk verified, which the relay gives only when asked for the profile.
  "tok-mark": { issuer: LIVE, user: "user_mark", emails: ["mark@example.com", "mark@work.example"] },
  "tok-dro": { issuer: LIVE, user: "user_dro" },
  "tok-eve": { issuer: LIVE, user: "user_eve" },
  // An account Clerk has banned: the relay refuses it when it reads the profile.
  "tok-ban": { issuer: LIVE, user: "user_ban", banned: true },
  // Mark's user id on a development instance: not him.
  "tok-dev": { issuer: "https://dev.clerk.accounts.dev", user: "user_mark" },
};

export function setup({ identity = true } = {}) {
  const db = new DatabaseSync(":memory:");
  for (const m of ["0003_tickets.sql", "0004_ticket_purge.sql", "0013_tickets_ip.sql", "0014_cs_members.sql", "0015_tickets_account.sql", "0017_ticket_message_author.sql", "0019_ticket_handled_to.sql", "0021_ticket_storage.sql", "0022_tickets_address.sql"]) {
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
  const DB = {
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try { const out = stmts.map((s) => exec(s.sql, s.args)); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; }
    },
  };
  const sent = [];
  const real = globalThis.fetch.real ?? globalThis.fetch;
  globalThis.fetch = Object.assign(async (url, init) => {
    if (String(url) !== "https://api.resend.com/emails") return real(url, init);
    sent.push({ url, ...JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: `mail-${sent.length}` }), { status: 200 });
  }, { real });
  const IDENTITY = {
    async whoami(token, { profile = false } = {}) {
      if (token === "tok-down") return { ok: false, error: "unavailable" };
      const a = ACCOUNTS[token];
      if (!a || (a.banned && profile)) return { ok: false, error: "signed_out" };
      const { banned, emails, ...signed } = a;
      return { ok: true, signed: profile ? { ...signed, emails: emails ?? [], email: emails?.[0] ?? "", name: "" } : signed };
    },
  };
  const env = {
    DB, IP_SALT: "salt", RESEND_API_KEY: "re_test", ADMIN_TOKEN: ADMIN, SUPPORT_NOTIFY: "ops@example.com",
    TRUSTED_ISSUERS: LIVE, TICKETS_RL: { limit: async () => ({ success: true }) }, ...(identity && { IDENTITY }),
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
  const addMember = async (user, name) =>
    (await req("/api/admin/cs-members", { method: "POST", token: ADMIN, body: { issuer: LIVE, user, name } })).body.handle;
  // A ticket from the public form; `at` backdates it and its first message.
  const ticket = async (subject, { status, at } = {}) => {
    const r = await req("/api/tickets", { method: "POST", body: { email: `${subject.toLowerCase().replace(/\W+/g, "")}@example.com`, subject, message: `About ${subject}` } });
    const id = r.body.number;
    if (status) db.prepare("UPDATE tickets SET status = ?1 WHERE id = ?2").run(status, id);
    if (at) {
      db.prepare("UPDATE tickets SET created_at = ?1, updated_at = ?1 WHERE id = ?2").run(at, id);
      db.prepare("UPDATE ticket_messages SET created_at = ?1 WHERE ticket_id = ?2").run(at, id);
    }
    return id;
  };
  return { env, ctx, db, sent, req, addMember, ticket };
}

