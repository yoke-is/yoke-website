// The tests' stand-in for D1 counts changed rows as D1 does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { overSqlite } from "./d1.mjs";

// Each statement and the `meta.changes` local D1 gave for it (wrangler 4, workerd).
const COUNTS = [
  ["INSERT INTO parent (id) VALUES (1), (2), (3)", 3],
  ["INSERT INTO child (id, parent) VALUES (1, 1), (2, 1), (3, 2) RETURNING id", 3],
  ["SELECT id FROM child", 0],
  ["UPDATE child SET n = 5 WHERE parent = 1", 2],
  ["UPDATE child SET n = 6 WHERE parent = 1 RETURNING id", 2],
  ["UPDATE child SET n = 7 WHERE parent = 9 RETURNING id", 0],
  ["DELETE FROM parent WHERE id = 1", 3],
  ["DELETE FROM parent WHERE id = 2 RETURNING id", 2],
  ["INSERT INTO noted (id) VALUES (1)", 2],
  ["INSERT INTO noted (id) VALUES (2) RETURNING id", 2],
];

const db = () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE parent (id INTEGER PRIMARY KEY);
    CREATE TABLE child (id INTEGER PRIMARY KEY, parent INTEGER NOT NULL REFERENCES parent (id) ON DELETE CASCADE, n INTEGER);
    CREATE TABLE noted (id INTEGER PRIMARY KEY);
    CREATE TABLE notes (id INTEGER);
    CREATE TRIGGER note AFTER INSERT ON noted BEGIN INSERT INTO notes (id) VALUES (new.id); END;`);
  return overSqlite(sqlite);
};

for (const how of ["run", "all"]) {
  test(`${how}() counts RETURNING, cascade and trigger rows`, async () => {
    const d = db();
    for (const [sql, changes] of COUNTS) assert.equal((await d.prepare(sql)[how]()).meta.changes, changes, sql);
  });
}

test("a batch counts each statement by itself, and undoes all of them when one fails", async () => {
  const d = db();
  assert.deepEqual((await d.batch(COUNTS.map(([sql]) => d.prepare(sql)))).map((r) => r.meta.changes), COUNTS.map(([, n]) => n));
  await assert.rejects(d.batch([d.prepare("DELETE FROM noted"), d.prepare("INSERT INTO child (id, parent) VALUES (9, 99)")]), /FOREIGN KEY/);
  assert.equal((await d.prepare("SELECT count(*) AS n FROM noted").first()).n, 2);
});

test("check sees every call's statement first, and can fail it", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("CREATE TABLE t (id INTEGER)");
  const d = overSqlite(sqlite, { check: (sql) => { if (sql.includes("INSERT")) throw new Error("D1 down"); } });
  const add = d.prepare("INSERT INTO t (id) VALUES (1) RETURNING id");
  for (const call of [() => add.first(), () => add.all(), () => add.run(), () => d.batch([add])]) await assert.rejects(call(), /D1 down/);
  assert.equal((await d.prepare("SELECT count(*) AS n FROM t").first()).n, 0);
});
