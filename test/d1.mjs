// A stand-in for D1 over real SQLite (node:sqlite), for the tests.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function d1(migrations = ["0002_releases_cache.sql", "0006_changelog_entries.sql", "0007_changelog_subscribers.sql", "0009_signup_release_mail.sql", "0010_blog_mail.sql", "0030_posts.sql"]) {
  const db = new DatabaseSync(":memory:");
  for (const m of migrations) db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  return overSqlite(db);
}

/** `db` behind D1's calls. `wait` runs before each call reaches the database, as a network round trip
 *  would; `check` gets each statement's SQL first and can throw. */
export function overSqlite(db, { wait = () => {}, check = () => {} } = {}) {
  const total = () => db.prepare("SELECT total_changes() AS n").get().n;
  // Like D1's, the count takes in the rows a statement gave back with RETURNING, and those that triggers
  // and a foreign key's cascade changed. node:sqlite's own count leaves out the last two.
  const exec = (sql, args) => {
    check(sql);
    const before = total();
    const results = db.prepare(sql).all(...args);
    return { results, meta: { changes: total() - before } };
  };
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => {
      if (a.length > 100) throw new Error(`D1 binds at most 100 parameters; got ${a.length}`);
      return stmt(sql, a);
    },
    first: async () => { await wait(); check(sql); return db.prepare(sql).get(...args) ?? null; },
    all: async () => { await wait(); return exec(sql, args); },
    run: async () => { await wait(); return exec(sql, args); },
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    // Like D1, a batch is one transaction.
    batch: async (stmts) => {
      await wait();
      db.exec("BEGIN");
      try { const out = stmts.map((s) => exec(s.sql, s.args)); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; }
    },
  };
}
