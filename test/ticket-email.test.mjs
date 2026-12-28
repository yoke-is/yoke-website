// Run: node --test test/ticket-email.test.mjs. Tickets run against real SQLite with the real migrations;
// Resend is faked, and emails are handed to the Worker's email handler as Cloudflare does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromAddress, provenFrom, readEmail, typedWords } from "../src/read-email.js";
import worker from "../src/worker.js";
import { REPLIES } from "./email-replies.mjs";
import { ADMIN, supportEnv } from "./ticket-email-env.mjs";

const PASS = "mx.cloudflare.net; dkim=pass header.d=example.com header.s=s1 header.b=abc; dmarc=pass header.from=example.com policy.dmarc=none; spf=pass smtp.mailfrom=pat@example.com";

const compose = ({ auth = PASS, from = "Pat <pat@example.com>", headers = [], body = "It works now, thanks.", type = "text/plain; charset=utf-8" } = {}) =>
  [...(auth ? [`Authentication-Results: ${auth}`] : []), `From: ${from}`, "Subject: Re: Crash on open", ...headers, `Content-Type: ${type}`, "", body].join("\n").replace(/\n/g, "\r\n");

/** A ticket support has answered, with replies by email on, and a way to send to it. */
async function start(over = {}) {
  const s = supportEnv({ TICKET_REPLY_ENABLED: "true", TICKET_REPLY_TO: "reply@mail.yoke.is", TICKET_REPLY_KEY: "k".repeat(40), ...over });
  const made = await s.req("/api/tickets", { email: "Pat@Example.com", subject: "Crash on open", message: "It crashed." });
  await s.req(`/api/admin/tickets/${made.number}/messages`, { message: "Try the new build." }, { authorization: `Bearer ${ADMIN}` });
  const mails = () => s.sent.map((m) => m);
  const to = mails().at(-1).reply_to;
  const send = async (raw = compose(), { at = to, envelope = "pat@example.com" } = {}) => {
    const bytes = new TextEncoder().encode(raw);
    let refused = null;
    await worker.email({ from: envelope, to: at, rawSize: bytes.length, raw: new Response(bytes).body, setReject: (why) => { refused = why; } }, s.env, s.ctx);
    await s.settle();
    return refused;
  };
  const said = () => s.env.DB.db.prepare("SELECT role, body FROM ticket_messages WHERE ticket_id = ? ORDER BY id").all(made.number).slice(2).map((m) => `${m.role}: ${m.body}`);
  return { ...s, id: made.number, to, send, said, mails };
}

test("a reply to a ticket's email joins the ticket as the person's, and support hears of it", async () => {
  const t = await start();
  assert.match(t.to, new RegExp(`^reply\\+${t.id}\\.[0-9a-f]{40}@mail\\.yoke\\.is$`));
  assert.match(t.mails().at(-1).text, /Reply to this email, or see the ticket here/);
  assert.equal(await t.send(), null);
  assert.deepEqual(t.said(), ["user: It works now, thanks."]);
  assert.equal(t.env.DB.db.prepare("SELECT status FROM tickets WHERE id = ?").get(t.id).status, "awaiting_support");
  const told = t.mails().at(-1);
  assert.deepEqual(told.to, ["ops@example.com"]);
  assert.match(told.text, /It works now, thanks\./);
});

test("the email that confirms a new ticket takes replies too", async () => {
  const t = await start();
  const ack = t.mails().find((m) => m.subject === "We've got your ticket");
  assert.equal(ack.reply_to, t.to);
  assert.match(ack.text, /Reply to this email to add to it/);
});

for (const [name, over] of [["the setting", { TICKET_REPLY_ENABLED: "false" }], ["the key", { TICKET_REPLY_KEY: undefined }], ["the address", { TICKET_REPLY_TO: "" }]]) {
  test(`without ${name}, emails carry no reply address and none is taken`, async () => {
    const on = await start();
    const t = await start(over);
    assert.equal(t.to, undefined);
    assert.match(t.mails().at(-1).text, /See the ticket or reply here/);
    assert.match(await t.send(compose(), { at: on.to }), /doesn't take replies/);
    assert.deepEqual(t.said(), []);
  });
}

test("only an address made here reaches a ticket", async () => {
  const t = await start();
  const other = `reply+${t.id + 1}${t.to.slice(t.to.indexOf("."))}`;
  for (const at of ["reply@mail.yoke.is", `reply+${t.id}@mail.yoke.is`, `reply+${t.id}.${"0".repeat(40)}@mail.yoke.is`, other, t.to.replace("mail.yoke.is", "yoke.is")]) {
    assert.match(await t.send(compose(), { at }), /couldn't match/, at);
  }
  assert.equal(await t.send(compose(), { at: t.to.toUpperCase() }), null);
  assert.equal(t.said().length, 1);
});

test("only the ticket's own address, proven by its domain, can write", async () => {
  const t = await start();
  const fails = {
    "someone else": compose({ from: "eve@example.com" }),
    "no check": compose({ auth: null }),
    "a failed check": compose({ auth: PASS.replace("dmarc=pass", "dmarc=fail") }),
    "a domain with no policy": compose({ auth: PASS.replace("dmarc=pass", "dmarc=none") }),
    "a pass for another domain": compose({ auth: PASS.replace("header.from=example.com", "header.from=evil.test") }),
    "another server's word": compose({ auth: PASS.replace("mx.cloudflare.net", "mx.evil.test") }),
    "a pass the sender wrote below Cloudflare's": compose({ auth: PASS.replace("dmarc=pass", "dmarc=fail"), headers: [`Authentication-Results: ${PASS}`] }),
    "a pass inside a comment": compose({ auth: "mx.cloudflare.net; spf=pass (dmarc=pass header.from=example.com)" }),
    "a pass inside the sender's address": compose({ auth: 'mx.cloudflare.net; spf=pass smtp.mailfrom="x; dmarc=pass header.from=example.com;"@evil.test; dmarc=fail header.from=example.com' }),
    "a pass inside the sender's address, and no other": compose({ auth: 'mx.cloudflare.net; spf=pass smtp.mailfrom="x; dmarc=pass header.from=example.com;"@evil.test' }),
    "two From headers": compose({ headers: ["From: eve@evil.test"] }),
    "two From addresses": compose({ from: "pat@example.com, eve@evil.test" }),
    "the address as a name": compose({ from: '"pat@example.com" <eve@evil.test>', auth: PASS.replaceAll("example.com", "evil.test") }),
  };
  for (const [name, raw] of Object.entries(fails)) assert.match(await t.send(raw), /couldn't match/, name);
  assert.deepEqual(t.said(), []);
});

test("a machine's answer is dropped without a word", async () => {
  const t = await start();
  for (const headers of [["Auto-Submitted: auto-replied"], ["Precedence: bulk"], ["X-Autoreply: yes"], ["List-Id: <l.example.com>"]]) {
    assert.equal(await t.send(compose({ headers })), null);
  }
  assert.equal(await t.send(compose(), { envelope: "" }), null);
  assert.deepEqual(t.said(), []);
  assert.equal(await t.send(compose({ headers: ["Auto-Submitted: no"] })), null);
  assert.equal(t.said().length, 1);
});

test("the same email delivered twice is added once", async () => {
  const t = await start();
  await t.send();
  assert.equal(await t.send(), null);
  assert.equal(t.said().length, 1);
});

test("the same words sent again later, or after support moved the ticket on, are a new reply", async () => {
  const t = await start();
  const db = t.env.DB.db;
  await t.send();
  db.prepare("UPDATE ticket_messages SET created_at = ? WHERE body LIKE 'It works%'").run(new Date(Date.now() - 7 * 3600e3).toISOString());
  await t.send();
  assert.equal(t.said().length, 2);
  db.prepare("UPDATE tickets SET status = 'resolved' WHERE id = ?").run(t.id);
  await t.send();
  assert.equal(t.said().length, 3);
  assert.equal(db.prepare("SELECT status FROM tickets WHERE id = ?").get(t.id).status, "awaiting_support");
});

test("the person is told when a reply can't be taken, and one that couldn't be saved comes again", async () => {
  const t = await start();
  assert.match(await t.send(compose({ body: "<p>Hi</p>", type: "text/html" })), /no plain text/);
  assert.match(await t.send(compose({ body: "> Try the new build." })), /no plain text/);
  assert.match(await t.send(compose({ body: "x".repeat(8001) })), /too long/);
  t.env.TICKETS_RL = { limit: async () => ({ success: false }) };
  assert.match(await t.send(), /too many/);
  delete t.env.TICKETS_RL;
  t.env.DB.failOn = "INSERT INTO ticket_messages";
  await assert.rejects(t.send(), /D1 down/);
  assert.deepEqual(t.said(), []);
  t.env.DB.failOn = null;
  assert.equal(await t.send(), null);
  assert.equal(t.said().length, 1);
});

test("a deleted ticket takes nothing", async () => {
  const t = await start();
  t.env.DB.db.prepare("UPDATE tickets SET status = 'deleted' WHERE id = ?").run(t.id);
  assert.match(await t.send(), /couldn't match/);
});

test("reads words in any encoding, from a nested email, and says a file was left out", async () => {
  const t = await start();
  const body = ["--a", 'Content-Type: multipart/alternative; boundary="b"', "", "--b", "Content-Type: text/plain; charset=iso-8859-1", "Content-Transfer-Encoding: quoted-printable", "",
    "Caf=E9 is =", "fixed.", "--b", "Content-Type: text/html", "", "<p>no</p>", "--b--", "--a", "Content-Type: image/png", "Content-Disposition: attachment; filename=x.png", "Content-Transfer-Encoding: base64", "", "AAAA", "--a--"].join("\n");
  assert.equal(await t.send(compose({ body, type: "multipart/mixed; boundary=a" })), null);
  assert.deepEqual(t.said(), ["user: Café is fixed.\n\n[Sent by email with a file, which Yoke didn't keep.]"]);
  const read = (type, text, extra = "") => readEmail(new TextEncoder().encode(`Content-Type: ${type}\n${extra}\n${text}`)).text;
  assert.equal(read("text/plain; charset=utf-8", btoa(String.fromCharCode(...new TextEncoder().encode("Olá\n"))), "Content-Transfer-Encoding: base64\n"), "Olá\n");
  assert.equal(read("text/plain; format=flowed", "one \ntwo\n> quoted \n> on\n-- \nPat"), "one two\n> quoted on\n-- \nPat");
});

test("keeps what the person typed and drops the quote and signature", () => {
  const cases = [
    ["Yes.\n\nOn Sun, Dec 27, 2026 at 9:00 AM Yoke <hello@yoke.is> wrote:\n\n> Try it.\n> More\n", "Yes."],
    ["Yes.\n\nOn Sun, Dec 27, 2026 at 9:00 AM Yoke\n<hello@yoke.is> wrote:\n> Try it.\n", "Yes."],
    ["Oui.\n\nLe dim. 27 déc. 2026 à 09:00, Yoke <hello@yoke.is> a écrit :\n> Try it.\n", "Oui."],
    ["> Which Mac?\nA mini.\n> Which build?\n0.1.45\n", "A mini.\n0.1.45"],
    ["Yes.\n\n-----Original Message-----\nFrom: Yoke\nTry it.", "Yes."],
    ["Yes.\n\n________________________________\nFrom: Yoke <hello@yoke.is>\nSent: Sunday\nTo: Pat\nSubject: Re: x\n\nTry it.", "Yes."],
    ["Yes.\n\nOn 27 Dec 2026, Yoke <hello@yoke.is> wrote:\nTry it.", "Yes."],
    ["Ja.\n\n________________________________\nVon: Support\nGesendet: Sonntag, 27. Dezember 2026 09:00\nAn: Pat\nBetreff: Re: x\n\nTry it.", "Ja."],
    ["Oui.\n\nDe : Yoke <hello@yoke.is>\nEnvoyé : dimanche\nÀ : Pat\nObjet : Re: x\n\nTry it.", "Oui."],
    ["Ja.\n\n-----Ursprüngliche Nachricht-----\nVon: Yoke <hello@yoke.is>\nGesendet: Sonntag\nAn: Pat\n\nTry it.", "Ja."],
    ["好的。\n\n发件人：Yoke <hello@yoke.is>\n发送时间：2026年12月27日\n收件人：Pat\n\nTry it.", "好的。"],
    ["Look:\nerror: yoke couldn't push to git@github.com\nhint: one\nhint: two", "Look:\nerror: yoke couldn't push to git@github.com\nhint: one\nhint: two"],
    ["Yoke account: pat@example.com\nMac: mini\nmacOS: 27", "Yoke account: pat@example.com\nMac: mini\nmacOS: 27"],
    ["--- System info ---\nMac: mini\nmacOS: 27\nYoke: 0.1.45", "--- System info ---\nMac: mini\nmacOS: 27\nYoke: 0.1.45"],
    ["Email: pat@example.com\nYoke: 0.1.45\nMac: mini\nmacOS: 27", "Email: pat@example.com\nYoke: 0.1.45\nMac: mini\nmacOS: 27"],
    ["Yes.\n-- \nPat\nExample Inc", "Yes."],
    ["Yes.\n\nSent from my iPhone", "Yes."],
    ["From: the menu I pressed Save.\nIt failed.", "From: the menu I pressed Save.\nIt failed."],
    ["It said this at 10:30:\nno room\n", "It said this at 10:30:\nno room"],
    ["The log says:\n> error 5\nWhat now?", "The log says:\n\nWhat now?".replace("\n\n", "\n")],
  ];
  for (const [text, want] of cases) assert.equal(typedWords(text), want, text);
});

for (const { app, language, from, text, typed } of REPLIES) {
  test(`keeps only the typed words of a reply from ${app}, in ${language}`, () => assert.equal(typedWords(text), typed, from));
}

test("typed words that look like a quote's start stay", () => {
  for (const text of [
    "I wrote at 10:30 to <hello@yoke.is>:\nno answer yet",
    "The log for 2026 says at 10:30:\nno room",
    "First part.\n\n----------\n\nSecond part.",
    "It fails when Outlook opens <https://aka.ms/abc>",
    "Thanks.\nI cannot open Outlook for iOS<https://aka.ms/o0ukef>",
    "The app still crashes.\n\nOn 2026-12-27 at 10:30 I sent the report to <hello@yoke.is>:\nIt fails after I click Save.\nPlease check the attached logs.",
    "Es geht nicht.\n\nAm 27.12.2026 um 10:30 schrieb ich an Yoke <hello@yoke.is>:\nBitte helfen.",
  ]) assert.equal(typedWords(text), text);
});

test("a typed heading right above an Outlook quote stays", () => {
  const typed = "The issue is not resolved.\n-----Please do not close this ticket-----";
  assert.equal(typedWords(`${typed}\nFrom: Yoke <hello@yoke.is>\nSent: Sunday\nTo: Pat\nSubject: Re: x\n\nTry it.`), typed);
});

test("an introduction with its address cut in two is known with no marked line below it", () => {
  assert.equal(typedWords("Jetzt geht es.\n\nAm Fr., 28. Nov. 2025 um 15:57 Uhr schrieb Yoke <\nhello@yoke.is>:\n\nTry the new build."), "Jetzt geht es.");
});

test("reads the From address only when there is one way to", () => {
  const from = (...values) => fromAddress(values.map((v) => ["from", v]));
  assert.equal(from("Pat (home) <Pat@Example.com>"), "pat@example.com");
  assert.equal(from('"Doe, Pat" <pat@example.com>'), "pat@example.com");
  for (const bad of ["", "pat", "a <b@c.com> <d@e.com>", "g: a@b.com;", "a@b@c.com", '"open <a@b.com>', "a@b.com <c@d.com>"]) assert.equal(from(bad), null, bad);
  assert.equal(from("a@b.com", "a@b.com"), null);
  assert.equal(provenFrom([["authentication-results", PASS]], "example.com"), true);
  assert.equal(provenFrom([["authentication-results", "mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass"]], "example.com"), true);
  assert.equal(provenFrom([["authentication-results", `${PASS} header.from=evil.test`]], "example.com"), true);
  assert.equal(provenFrom([["authentication-results", PASS.replace("policy.dmarc=none", "header.from=evil.test")]], "example.com"), false);
  // Exactly one result in the line as it came, and a comment parts the words around it.
  assert.equal(provenFrom([["authentication-results", PASS.replace("policy.", "(p=none) policy.")]], "example.com"), true);
  assert.equal(provenFrom([["authentication-results", `${PASS} (dmarc=none)`]], "example.com"), false);
  assert.equal(provenFrom([["authentication-results", PASS.replace("dmarc=pass", "dmarc=pa(x)ss")]], "example.com"), false);
});

test("a long email is read in a few passes, however many lines end in wrote:", (t) => {
  const lines = 300, read = t.mock.method(RegExp.prototype, "test");
  const words = typedWords("she wrote:\n".repeat(lines));
  const calls = read.mock.callCount();
  read.mock.restore();
  assert.equal(words.split("\n").length, lines);
  assert.ok(calls < 50 * lines, `${calls} checks for ${lines} lines`);
});

test("a quote that starts on the last marked line is still cut there", () => {
  assert.equal(typedWords("Thanks.\n> On Sun, Dec 27, 2026, Yoke <hello@yoke.is> wrote:\nTry the new build."), "Thanks.");
});
