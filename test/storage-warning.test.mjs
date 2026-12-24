// The mails that say messages to the customer success group, or support tickets, are running out of room
// (src/support-dm.js warnStorage and warnTicketStorage).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { STORE, warnStorage, warnTicketStorage } from "../src/support-dm.js";
import { STORE as TICKETS } from "../src/tickets.js";
import { DIGEST_CRON } from "../src/digest.js";
import { setup } from "./support-env.mjs";

const WARN_AT = 0.8 * STORE.all;

function site(t) {
  const s = setup();
  for (const m of ["0016_cs_messages.sql", "0023_message_storage.sql"]) s.db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), "utf8"));
  s.stored = (bytes) => s.db.prepare("UPDATE message_storage SET bytes = ?").run(bytes);
  s.ticketsStored = (bytes) => s.db.prepare("UPDATE ticket_storage SET bytes = ?").run(bytes);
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

test("tickets get their own mails from 80% of their own limit, and once full", async (t) => {
  const s = site(t);
  const at = (time) => new Date(`2026-06-01T${time}:00Z`);
  s.ticketsStored(0.8 * TICKETS.all - 1);
  assert.equal(await warnTicketStorage(s.env, at("00:00")), null);
  assert.deepEqual(s.answers, []);
  for (const [bytes, time] of [[0.8 * TICKETS.all, "00:15"], [TICKETS.all - 1, "00:30"], [TICKETS.all, "00:45"], [TICKETS.all + 9000, "01:00"]]) {
    s.ticketsStored(bytes);
    await warnTicketStorage(s.env, at(time));
  }
  assert.deepEqual(s.answers, [200, 200, 200, 200]);
  assert.deepEqual(s.mails.map((m) => [m.to, m.subject]), [
    [["ops@example.com"], "Support tickets: storage is over 80% full"], [["ops@example.com"], "Support tickets: storage is full"]]);
  assert.match(s.mails[0].text, /Once it is full, new ones and replies from people are refused/);
  assert.match(s.mails[1].text, /New tickets and replies from people are refused until some is freed/);
  // Both say new tickets lose their diagnostics, which is so from well under 80%.
  assert.ok(TICKETS.diagnostics < 0.8 * TICKETS.all);
  for (const m of s.mails) assert.match(m.text, /new tickets are kept without their diagnostics, until all tickets together take less than 100 MB/);
  // The same day's mails about messages are others: neither stands in for the other.
  s.stored(STORE.all);
  await warnStorage(s.env, at("01:15"));
  assert.deepEqual([s.mails.length, s.answers.at(-1)], [3, 200]);
});

test("the requests the ticket mail gives list the tickets and make room", async (t) => {
  const s = site(t);
  s.ticketsStored(TICKETS.all);
  await warnTicketStorage(s.env);
  const urls = [...s.mails[0].text.matchAll(/curl (?:-X (\w+) )?-H "authorization: Bearer \$ADMIN_TOKEN" "https:\/\/yoke\.is([^"]+)"/g)].map((m) => [m[1] ?? "GET", m[2]]);
  assert.deepEqual(urls.map(([method]) => method), ["GET", "DELETE"]);
  s.ticketsStored(0);
  const id = await s.ticket("Old one", { status: "resolved" });
  const before = s.db.prepare("SELECT bytes FROM ticket_storage").get().bytes;
  const list = await s.req(urls[0][1], { token: s.env.ADMIN_TOKEN });
  assert.deepEqual(list.body.tickets.map((x) => x.id), [id]);
  assert.equal((await s.req(urls[1][1].replace("NUMBER", id), { method: urls[1][0], token: s.env.ADMIN_TOKEN })).status, 200);
  assert.ok(s.db.prepare("SELECT bytes FROM ticket_storage").get().bytes < before);
});

test("the 15-minute cron sends the ticket mail, also when the check on messages fails", async (t) => {
  const s = site(t);
  t.mock.method(console, "error", () => {});
  s.ticketsStored(TICKETS.all);
  s.db.exec("DROP TRIGGER message_storage_added; DROP TRIGGER message_storage_removed; DROP TABLE message_storage");
  const cron = async (when) => {
    const pending = [];
    await worker.scheduled({ cron: when }, s.env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
  };
  await cron(DIGEST_CRON);
  assert.equal(s.mails.length, 0);
  await cron("*/15 * * * *");
  assert.deepEqual(s.mails.map((m) => m.subject), ["Support tickets: storage is full"]);
  // And a failed check on tickets is caught too.
  s.db.exec("UPDATE ticket_storage SET bytes = 0; ALTER TABLE ticket_storage RENAME TO elsewhere");
  await cron("*/15 * * * *");
  assert.equal(s.mails.length, 1);
});
