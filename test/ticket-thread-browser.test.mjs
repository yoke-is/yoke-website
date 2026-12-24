// yoke.is/support/t and yoke.is/admin in headless Chrome against the real Worker: what each page says when a
// ticket has more messages than it shows, and what a person reads when their ticket takes no more replies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { setup } from "./support-env.mjs";
import { THREAD_MAX } from "../src/tickets.js";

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
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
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
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");

    // Pasted over the old link in the same tab, a ticket's new link opens the ticket.
    const fresh = "f".repeat(48);
    s.db.prepare("UPDATE tickets SET token = ?1 WHERE id = ?2").run(fresh, id);
    assert.deepEqual((await shown(pages[0])).messages, 0);
    assert.match(await evaluate(`document.getElementById("ticket-meta").textContent`), /If it was replaced, use the new one/);
    await evaluate(`void (location.hash = "${fresh}")`);
    for (let n = 0; n < 250 && !(await evaluate(`document.querySelectorAll("#ticket-thread li").length`)); n++) await sleep(20);
    assert.equal(await evaluate(`document.querySelectorAll("#ticket-thread li").length`), THREAD_MAX);
    assert.deepEqual(errors, []);
  }, page);
});
