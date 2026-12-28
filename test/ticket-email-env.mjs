// The Worker's environment for the ticket email tests: real SQLite, every migration, and Resend faked.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/worker.js";
import { overSqlite } from "./d1.mjs";

export const ADMIN = "a".repeat(48);

export function supportEnv(over) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrations = new URL("../migrations/", import.meta.url);
  for (const m of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(m, migrations), "utf8"));
  const DB = { db, failOn: null };
  Object.assign(DB, overSqlite(db, { check: (sql) => { if (DB.failOn && sql.includes(DB.failOn)) throw new Error("D1 down"); } }));
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return Response.json({ id: `mail-${sent.length}` });
  };
  const env = { DB, IP_SALT: "salt", RESEND_API_KEY: "re_test", ADMIN_TOKEN: ADMIN, SUPPORT_NOTIFY: "ops@example.com", ...over };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const settle = () => Promise.all(pending.splice(0));
  const req = async (path, body, headers = {}) => {
    const res = await worker.fetch(new Request(`https://yoke.is${path}`, {
      method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...headers }, body: JSON.stringify(body),
    }), env, ctx);
    await settle();
    return res.json();
  };
  return { env, ctx, sent, settle, req };
}
