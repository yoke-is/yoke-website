// Making room in the messages to the customer success group: /api/admin/messages (src/support-dm.js) and
// its tool, tools/message-room.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import worker from "../src/worker.js";
import { ACCOUNTS_MAX, STORE } from "../src/support-dm.js";
import { ADMIN, LIVE, setup } from "./support-env.mjs";

const PATH = "/api/admin/messages";
const EVE = { issuer: LIVE, user: "user_eve" };

async function site() {
  const s = setup();
  s.db.exec("PRAGMA foreign_keys = ON"); // as D1 has it
  for (const m of ["0016_cs_messages.sql", "0023_message_storage.sql"]) s.db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  s.mark = await s.addMember("user_mark", "Mark");
  s.ann = await s.addMember("user_ann", "Ann");
  s.send = (token, body, path = "/api/support/messages") => s.req(path, { method: "POST", token, body });
  s.admin = (method, body, token = ADMIN) => s.req(PATH, { method, body, token });
  s.one = (sql) => Object.values(s.db.prepare(sql).get())[0];
  // user_eve writes to Mark (who answers) and Ann, user_dro to Mark.
  for (const [token, body, path] of [
    ["tok-eve", { to: s.mark, message: "é" }], ["tok-mark", { message: "answer" }, "/api/support/messages/1"],
    ["tok-eve", { to: s.ann, message: "hello" }], ["tok-dro", { to: s.mark, message: "hi" }],
  ]) assert.equal((await s.send(token, body, path)).status, 200);
  return s;
}

test("the admin list has the largest accounts first, with counts and no words", async () => {
  const s = await site();
  s.db.exec("UPDATE cs_conversations SET name = 'Eve ' || id WHERE user_id = 'user_eve'; UPDATE cs_messages SET created_at = '2026-02-0' || id");
  const { status, body } = await s.admin("GET");
  assert.equal(status, 200);
  assert.deepEqual(body, {
    ok: true, bytes: 4 * 2304 + 2 + 6 + 5 + 2, limit: STORE.all, more: false,
    accounts: [
      { ...EVE, name: "Eve 2", conversations: 2, messages: 2, answers: 1, bytes: 3 * 2304 + 2 + 6 + 5, newest: "2026-02-03" },
      { issuer: LIVE, user: "user_dro", name: body.accounts[1].name, conversations: 1, messages: 1, answers: 0, bytes: 2304 + 2, newest: "2026-02-04" },
    ],
  });
  // The same user id at another issuer is another account; past the page, it says there are more.
  const add = s.db.prepare("INSERT INTO cs_conversations (issuer, user_id, member, name, created_at, updated_at) VALUES (?, ?, ?, 'n', '2026-01-01', '2026-01-01') RETURNING id");
  for (let i = 2; i <= ACCOUNTS_MAX; i++) {
    const { id } = add.get(i === 2 ? "https://elsewhere.example" : LIVE, i === 2 ? "user_eve" : `user_${i}`, s.mark);
    s.db.prepare("INSERT INTO cs_messages (conversation, role, body, created_at) VALUES (?, 'user', 'x', '2026-01-01')").run(id);
    const { accounts, more } = (await s.admin("GET")).body;
    assert.deepEqual([accounts.length, more], [Math.min(i + 1, ACCOUNTS_MAX), i + 1 > ACCOUNTS_MAX]);
  }
});

test("deleting one account's messages says what went, frees its room and leaves everyone else's", async () => {
  const s = await site();
  s.db.prepare("INSERT INTO cs_conversations (issuer, user_id, member, name, created_at, updated_at) VALUES ('https://elsewhere.example', 'user_eve', ?, 'n', '2026-01-01', '2026-01-01')").run(s.mark);
  s.db.exec("INSERT INTO cs_messages (conversation, role, body, created_at) SELECT id, 'user', 'x', '2026-01-01' FROM cs_conversations WHERE issuer = 'https://elsewhere.example'");
  s.db.prepare("UPDATE message_storage SET bytes = bytes + ?").run(STORE.all - 3 * 2304);
  assert.equal((await s.send("tok-dro", { to: s.mark, message: "x" })).status, 503, "full");
  assert.deepEqual(await s.admin("DELETE", EVE), { status: 200, body: { ok: true, messages: 3, bytes: 3 * 2304 + 2 + 6 + 5, conversations: 2, kept: 0 } });
  assert.equal((await s.send("tok-dro", { to: s.mark, message: "x" })).status, 200, "room again");
  assert.deepEqual([s.one("SELECT count(*) FROM cs_messages"), s.one("SELECT group_concat(issuer || ' ' || user_id, ', ') FROM (SELECT * FROM cs_conversations ORDER BY id)")], [3, `${LIVE} user_dro, https://elsewhere.example user_eve`]);
  assert.deepEqual(await s.admin("DELETE", EVE), { status: 404, body: { ok: false, error: "not_found" } });
});

test("where the account is blocked, its messages go and the member can still unblock it", async () => {
  const s = await site();
  assert.equal((await s.req("/api/support/messages/1/block", { method: "POST", token: "tok-mark" })).status, 200);
  assert.deepEqual((await s.admin("DELETE", EVE)).body, { ok: true, messages: 3, bytes: 3 * 2304 + 2 + 6 + 5, conversations: 1, kept: 1 });
  const seen = (await s.req("/api/support/messages", { token: "tok-mark" })).body.conversations.find((c) => c.id === 1);
  assert.deepEqual([seen.blocked, seen.messages], [true, []]);
  assert.equal((await s.req("/api/support/messages/1/block", { method: "DELETE", token: "tok-mark" })).status, 200);
});

test("only the admin token lists or deletes, members included, and a bad request deletes nothing", async () => {
  const s = await site();
  for (const token of ["", "tok-mark", "a".repeat(47)]) {
    for (const [method, body] of [["GET"], ["DELETE", EVE]]) assert.equal((await s.admin(method, body, token)).status, 401);
  }
  for (const body of [null, {}, { user: "user_eve" }, { issuer: LIVE }, { issuer: LIVE, user: "" }, { issuer: LIVE, user: ["user_eve"] }]) {
    assert.deepEqual(await s.admin("DELETE", body), { status: 400, body: { ok: false, error: "invalid_account" } });
  }
  assert.deepEqual((await s.admin("DELETE")).body, { ok: false, error: "invalid_json" });
  assert.equal((await s.admin("POST", EVE)).status, 405);
  delete s.env.ADMIN_TOKEN;
  assert.equal((await s.admin("DELETE", EVE)).status, 503);
  assert.equal(s.one("SELECT count(*) FROM cs_messages"), 4);
});

test("the tool lists, asks for --yes before it deletes, and says what it deleted", async (t) => {
  const s = await site();
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const r = await worker.fetch(new Request(`https://yoke.is${req.url}`, { method: req.method, headers: req.headers, body: body || undefined }), s.env, s.ctx);
    res.writeHead(r.status).end(await r.text());
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const run = (...args) => runWith({}, ...args);
  const runWith = (env, ...args) => new Promise((done) => execFile(process.execPath, [fileURLToPath(new URL("../tools/message-room.mjs", import.meta.url)), ...args],
    { env: { SITE: base, ADMIN_TOKEN: ADMIN, ...env } }, (err, stdout, stderr) => done([err?.code ?? 0, stdout + stderr])));
  const [code, listed] = await run("list");
  assert.equal(code, 0);
  assert.match(listed, /^0\.01 MB of 50\.00 MB used\nuser_eve  0\.01 MB  2 written, 1 answered, 2 conversation\(s\)/);
  const [asked, why] = await run("remove", "user_eve", "user_dro");
  assert.equal(asked, 1);
  assert.match(why, /deletes every conversation started by user_eve, user_dro, for good\. Run it again with --yes/);
  assert.equal(s.one("SELECT count(*) FROM cs_messages"), 4);
  assert.deepEqual(await run("remove", "user_eve", "user_dro", "--yes"), [0, "user_eve: deleted 3 message(s), 0.01 MB, and 2 conversation(s)\nuser_dro: deleted 1 message(s), 0.00 MB, and 1 conversation(s)\n"]);
  assert.deepEqual(await run("remove", "user_eve", "user_dro", "user_ann", "--yes"), [1, "message-room: user_eve: the site answered 404 not_found. Not tried: user_dro, user_ann\n"]);
  const [refused, words] = await runWith({ ADMIN_TOKEN: "sekrit\nmore" }, "list");
  assert.equal(refused, 1);
  assert.doesNotMatch(words, /sekrit|more/);
  const other = createServer((req, res) => res.end("<html>another site</html>"));
  await new Promise((done) => other.listen(0, "127.0.0.1", done));
  t.after(() => other.close());
  for (const args of [["list"], ["remove", "user_eve", "--yes"]]) {
    const [failed, said] = await runWith({ SITE: `http://127.0.0.1:${other.address().port}` }, ...args);
    assert.equal(failed, 1);
    assert.match(said, /didn't answer as the site does/);
  }
  for (const args of [[], ["remove"], ["remove", "--yes"], ["remove", "eve@example.com", "--yes"], ["list", "x"]]) assert.equal((await run(...args))[0], 2);
});
