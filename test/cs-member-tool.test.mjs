// tools/cs-member.mjs run as a person runs it, against a local server standing in for the site and Clerk.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("../tools/cs-member.mjs", import.meta.url));

async function start(t) {
  const asked = [];
  const server = createServer((req, res) => {
    asked.push(`${req.method} ${req.url.split("?")[0]} ${req.headers.authorization}`);
    res.end(JSON.stringify(req.url.startsWith("/v1/users")
      ? [{ id: "user_ada", email_addresses: [{ email_address: "ada@example.com", verification: { status: "verified" } }] }]
      : { ok: true, handle: "cs_0123456789abcdef", members: [{ handle: "cs_0123456789abcdef", name: "Ada", added_at: "2026-01-01" }] }));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const run = (env, ...args) => new Promise((done) => execFile(process.execPath, [TOOL, ...args],
    { env: { SITE: base, CLERK_API_URL: base, ADMIN_TOKEN: "good-admin", CLERK_SECRET_KEY: "good-clerk", ...env } },
    (err, stdout, stderr) => done({ code: err?.code ?? 0, out: stdout + stderr })));
  return { asked, run };
}

test("a malformed admin token or Clerk key is refused by name, never printed and never sent", async (t) => {
  const { asked, run } = await start(t);
  for (const bad of ["sekrit\nmore", "sekrit\r\nmore", "sekrit more", "sekrit\u00e9more", "sekrit\u{1f511}more"]) {
    for (const [name, ...args] of [["ADMIN_TOKEN", "list"], ["ADMIN_TOKEN", "remove", "cs_0123456789abcdef"], ["CLERK_SECRET_KEY", "add", "ada@example.com", "Ada"]]) {
      const { code, out } = await run({ [name]: bad }, ...args);
      assert.equal(code, 1);
      assert.match(out, new RegExp(`^cs-member: ${name} has a space`));
      assert.doesNotMatch(out, /sekrit|more/);
    }
  }
  assert.deepEqual(asked, []);
});

test("with good ones it lists, adds and removes, and prints neither", async (t) => {
  const { asked, run } = await start(t);
  assert.deepEqual(await run({}, "list"), { code: 0, out: "cs_0123456789abcdef  Ada  (added 2026-01-01)\n" });
  assert.deepEqual(await run({}, "add", "ada@example.com", "Ada"), { code: 0, out: "added cs_0123456789abcdef\n" });
  assert.deepEqual(await run({}, "remove", "cs_0123456789abcdef"), { code: 0, out: "removed cs_0123456789abcdef\n" });
  assert.deepEqual(asked, [
    "GET /api/admin/cs-members Bearer good-admin", "GET /v1/users Bearer good-clerk",
    "POST /api/admin/cs-members Bearer good-admin", "DELETE /api/admin/cs-members/cs_0123456789abcdef Bearer good-admin",
  ]);
  assert.equal((await run({ ADMIN_TOKEN: "good-admin\n" }, "list")).code, 0, "a line break at the end, as a file has, is left out");
  assert.equal(asked.at(-1), "GET /api/admin/cs-members Bearer good-admin");
  assert.deepEqual(await run({ ADMIN_TOKEN: "" }, "list"), { code: 1, out: "cs-member: ADMIN_TOKEN is not set\n" });
});
