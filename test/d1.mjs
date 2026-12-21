// A D1-shaped shim over real SQLite (node:sqlite) with the real migrations, for the tests.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function d1(migrations = ["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql", "0009_signup_release_mail.sql", "0010_blog_mail.sql"]) {
  const db = new DatabaseSync(":memory:");
  for (const m of migrations) db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  const exec = (sql, args) => (/^\s*SELECT|RETURNING/i.test(sql)
    ? { results: db.prepare(sql).all(...args), meta: { changes: 0 } }
    : { results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } });
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => {
      if (a.length > 100) throw new Error(`D1 binds at most 100 parameters; got ${a.length}`);
      return stmt(sql, a);
    },
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => exec(sql, args),
    run: async () => exec(sql, args),
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try { const out = stmts.map((s) => exec(s.sql, s.args)); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; }
    },
  };
}
