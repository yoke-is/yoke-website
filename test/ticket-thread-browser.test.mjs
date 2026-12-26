// yoke.is/support/t and yoke.is/admin in headless Chrome against the real Worker: what each page says when a
// ticket has more messages than it shows, and what a person reads when their ticket takes no more replies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { setup } from "./support-env.mjs";
import { STORE, THREAD_MAX } from "../src/tickets.js";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the ticket pages' checks");

const CLERK = `window.Clerk = { load: async () => {}, session: { getToken: async () => "tok-mark" } }`;

test("ticket pages: older messages left out are said to be, and a full ticket says where to write", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  await s.addMember("user_mark", "Mark");
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  const page = (req) => worker.fetch(req, new URL(req.url).pathname === "/admin" ? pageEnv : s.env, s.ctx);
  const id = await s.ticket("Long one");
  const { token } = s.db.prepare("SELECT token FROM tickets WHERE id = ?1").get(id);
  const add = (n) => { for (let i = 0; i < n; i++) s.db.prepare("INSERT INTO ticket_messages (ticket_id, role, body, created_at) VALUES (?1, 'user', 'More', '2026-12-01T00:00:00.000Z')").run(id); };
  add(THREAD_MAX - 1);

  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `${CLERK}; const every = setInterval; window.setInterval = (f, ms) => (window.readAgain = f, every(f, ms));` });
    const shown = async (url) => {
      await send("Page.navigate", { url: "about:blank" });
      await send("Page.navigate", { url: origin + url });
      for (let n = 0; n < 250 && !(await evaluate(`document.querySelectorAll("#ticket-thread li").length`)); n++) await sleep(20);
      return evaluate(`({ messages: document.querySelectorAll("#ticket-thread li").length,
        note: document.getElementById("ticket-older").checkVisibility() ? document.getElementById("ticket-older").textContent : null })`);
    };
    const pages = [`/support/t/index.html#${token}`, `/admin#t${id}`];
    for (const url of pages) assert.deepEqual(await shown(url), { messages: THREAD_MAX, note: null }, url);
    add(1);
    for (const url of pages) assert.deepEqual(await shown(url), { messages: THREAD_MAX, note: `Only the newest ${THREAD_MAX} messages are shown.` }, url);

    await shown(pages[0]);
    await evaluate(`document.querySelector("#reply-form textarea").value = "One more"; document.getElementById("reply-form").requestSubmit()`);
    for (let n = 0; n < 250 && !(await evaluate(`document.getElementById("reply-status").textContent`)); n++) await sleep(20);
    assert.equal(await evaluate(`document.getElementById("reply-status").textContent`), "This ticket can't take more replies. Email hello@yoke.is instead.");
    assert.equal(await evaluate(`document.querySelector("#reply-form textarea").value`), "One more", "what they wrote is kept");
    // Both forms say where to write while tickets can't be stored, and keep what the person wrote.
    const FULL = "We can't take messages here right now. Email hello@yoke.is instead.";
    const stored = s.db.prepare("SELECT bytes FROM ticket_storage").get().bytes;
    s.db.prepare("DELETE FROM ticket_messages WHERE id > (SELECT max(id) - 2 FROM ticket_messages)").run();
    s.db.prepare("UPDATE ticket_storage SET bytes = ?1").run(STORE.all);
    await evaluate(`document.getElementById("reply-status").textContent = ""; document.getElementById("reply-form").requestSubmit()`);
    for (let n = 0; n < 250 && !(await evaluate(`document.getElementById("reply-status").textContent`)); n++) await sleep(20);
    assert.equal(await evaluate(`document.getElementById("reply-status").textContent`), FULL);
    await send("Page.navigate", { url: `${origin}/support/index.html` });
    for (let n = 0; n < 250 && !(await evaluate(`Boolean(document.getElementById("ticket-form")) && document.readyState === "complete"`)); n++) await sleep(20);
    await evaluate(`(() => { const f = document.getElementById("ticket-form"); const e = f.elements;
      e.email.value = "pat@example.com"; e.subject.value = "Crash"; e.message.value = "It crashed."; f.requestSubmit(); })()`);
    for (let n = 0; n < 250 && !/Email|again/.test(await evaluate(`document.getElementById("ticket-status").textContent`)); n++) await sleep(20);
    assert.equal(await evaluate(`document.getElementById("ticket-status").textContent`), FULL);
    assert.equal(await evaluate(`document.getElementById("ticket-form").elements.message.value`), "It crashed.");
    s.db.prepare("UPDATE ticket_storage SET bytes = ?1").run(stored);
    add(2);
    await shown(pages[0]);

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");

    // Copy link gives the ticket's own link, says so, and shows the link when the browser refuses.
    const copyRow = () => evaluate(`document.getElementById("ticket-link").checkVisibility()`);
    const copied = async () => {
      await evaluate(`document.getElementById("copy-ticket-link").click()`);
      for (let n = 0; n < 250 && !(await evaluate(`document.getElementById("copy-status").textContent`)); n++) await sleep(20);
      return evaluate(`document.getElementById("copy-status").textContent`);
    };
    assert.equal(await copyRow(), true);
    await evaluate(`void (window.copied = [], navigator.clipboard.writeText = async (t) => { copied.push(t); })`);
    assert.equal(await copied(), "Link copied");
    assert.deepEqual(await evaluate(`copied`), [`${origin}/support/t/#${token}`]);
    await evaluate(`void (navigator.clipboard.writeText = async () => { throw new Error("refused"); })`);
    assert.equal(await copied(), `Copy this link: ${origin}/support/t/#${token}`);
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "a long link wraps at 390px");

    // Pasted over the old link in the same tab, a ticket's new link opens the ticket.
    const fresh = "f".repeat(48);
    s.db.prepare("UPDATE tickets SET token = ?1 WHERE id = ?2").run(fresh, id);
    // The page was open when its link was replaced: the next read, or a reply, stops offering it to copy.
    const gone = async () => { for (let n = 0; n < 250 && await copyRow(); n++) await sleep(20); return !(await copyRow()); };
    assert.equal(await copyRow(), true);
    await evaluate(`readAgain()`);
    assert.equal(await gone(), true, "after a read");
    await evaluate(`document.getElementById("ticket-link").hidden = false; document.querySelector("#reply-form textarea").value = "Any news?"; document.getElementById("reply-form").requestSubmit()`);
    assert.equal(await gone(), true, "after a reply");
    assert.deepEqual((await shown(pages[0])).messages, 0);
    assert.match(await evaluate(`document.getElementById("ticket-meta").textContent`), /If it was replaced, use the new one/);
    assert.equal(await copyRow(), false, "a link that doesn't work isn't offered to copy");
    await evaluate(`void (location.hash = "${fresh}")`);
    for (let n = 0; n < 250 && !(await evaluate(`document.querySelectorAll("#ticket-thread li").length`)); n++) await sleep(20);
    assert.equal(await evaluate(`document.querySelectorAll("#ticket-thread li").length`), THREAD_MAX);
    assert.deepEqual(errors, []);
  }, page);
});
