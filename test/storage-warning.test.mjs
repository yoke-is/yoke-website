// The mail that says messages to the customer success group are running out of room (src/support-dm.js warnStorage).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { STORE, WARN_AT, warnStorage } from "../src/support-dm.js";
import { DIGEST_CRON } from "../src/digest.js";
import { setup } from "./support-env.mjs";

function site(t) {
  const s = setup();
  for (const m of ["0016_cs_messages.sql", "0023_message_storage.sql"]) s.db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  s.stored = (bytes) => s.db.prepare("UPDATE message_storage SET bytes = ?").run(bytes);
  // Resend as it is with an idempotency key: the same mail again is dropped, another under that key refused.
  s.mails = [];
  s.answers = [];
  s.status = 200;
  const seen = new Map();
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(String(url), "https://api.resend.com/emails");
    const key = init.headers["idempotency-key"];
    const status = s.status !== 200 ? s.status : seen.has(key) && seen.get(key) !== init.body ? 409 : 200;
    s.answers.push(status);
    if (status === 200 && !seen.has(key)) {
      seen.set(key, init.body);
      s.mails.push(JSON.parse(init.body));
    }
    return new Response(JSON.stringify(status === 200 ? { id: key } : { name: "error" }), { status });
  });
  return s;
}

test("under 80% nothing is sent; from there one mail a day, and another once it is full", async (t) => {
  const s = site(t);
  assert.equal(WARN_AT, 0.8 * STORE.all);
  const at = (day, time = "00:00") => new Date(`2026-06-0${day}T${time}:00Z`);
  s.stored(WARN_AT - 1);
  assert.equal(await warnStorage(s.env, at(1)), null);
  assert.deepEqual(s.answers, []);
  for (const [bytes, time] of [[WARN_AT, "00:00"], [WARN_AT + 5000, "00:15"], [STORE.all - 1, "23:45"]]) {
    s.stored(bytes);
    await warnStorage(s.env, at(1, time));
  }
  assert.deepEqual(s.answers, [200, 200, 200]);
  assert.deepEqual(s.mails.map((m) => [m.to, m.subject]), [[["ops@example.com"], "Support messages: storage is over 80% full"]]);
  assert.match(s.mails[0].text, /node tools\/message-room\.mjs remove USER\.\.\. --yes/);
  s.stored(STORE.all);
  await warnStorage(s.env, at(1, "23:50"));
  assert.equal(s.mails.length, 2, "full");
  s.stored(STORE.all + 9000);
  await warnStorage(s.env, at(1, "23:55"));
  assert.deepEqual(s.mails.map((m) => m.subject), ["Support messages: storage is over 80% full", "Support messages: storage is full"]);
  assert.match(s.mails[1].text, /refused until some is freed/);
  await warnStorage(s.env, at(2));
  assert.equal(s.mails.length, 3, "again the next day");
  s.stored(0);
  assert.equal(await warnStorage(s.env, at(3)), null);
  assert.ok(!s.answers.includes(409));
});

test("the 15-minute cron sends it and tries a failed one again; the daily one doesn't", async (t) => {
  const s = site(t);
  t.mock.method(console, "error", () => {});
  s.stored(WARN_AT);
  const cron = async (when) => {
    const pending = [];
    await worker.scheduled({ cron: when }, s.env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
  };
  await cron(DIGEST_CRON);
  assert.deepEqual(s.answers, []);
  s.status = 500;
  await cron("*/15 * * * *");
  assert.deepEqual([s.answers, s.mails.length], [[500], 0]);
  s.status = 200;
  await cron("*/15 * * * *");
  assert.equal(s.mails.length, 1);
  // Before the table is there, the rest of the cron still runs.
  s.db.exec("DROP TRIGGER message_storage_added; DROP TRIGGER message_storage_removed; DROP TABLE message_storage");
  await cron("*/15 * * * *");
  assert.equal(s.mails.length, 1);
});
