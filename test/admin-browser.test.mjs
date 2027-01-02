// yoke.is/admin in headless Chrome against the real Worker: a stand-in for Clerk signs the page in as
// the account named in ?as=, and the fake Identity entrypoint (test/support-env.mjs) says who that is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { setup } from "./support-env.mjs";
import { QUEUE_PAGE } from "../src/support-queue.js";
import { addMessage } from "../src/tickets.js";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the support queue page checks");

const CLERK = `(() => {
  const as = new URLSearchParams(location.search).get("as");
  window.Clerk = { load: async () => {}, session: as ? { getToken: async () => window.testToken === undefined ? as : window.testToken } : null };
})()`;

test("admin page: a member works the queue; anyone else sees a refusal and no tickets", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  // Served as production would: the Worker answers /admin and /api, with no issuer so no real Clerk loads.
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  const page = (req) => worker.fetch(req, new URL(req.url).pathname === "/admin" ? pageEnv : s.env, s.ctx);
  const mark = await s.addMember("user_mark", "Mark");
  const waiting = await s.ticket("Cannot sign in", { at: "2026-12-18T10:00:00.000Z" });
  s.db.prepare("UPDATE tickets SET type = 'bug' WHERE id = ?1").run(waiting);
  const answered = await s.ticket("Billing question", { status: "awaiting_user", at: "2026-12-01T10:00:00.000Z" });
  await s.ticket("Old one", { status: "resolved", at: "2026-11-01T10:00:00.000Z" });

  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
    const until = async (expr, what) => {
      for (let n = 0; n < 250; n++) { if (await evaluate(expr)) return; await sleep(20); }
      assert.fail(`timed out waiting for ${what}: ${await evaluate(`document.getElementById("admin-status").textContent`)}`);
    };
    const open = async (as) => {
      await send("Page.navigate", { url: `${origin}/admin${as === undefined ? "" : `?as=${as}`}` });
      await until(`document.readyState === "complete" && document.getElementById("admin-status").textContent !== "Loading…"`, "the page to settle");
    };
    const shown = () => evaluate(`({ note: document.getElementById("admin-status").textContent,
      queue: !document.getElementById("queue").hidden, ticket: !document.getElementById("ticket").hidden,
      items: document.querySelectorAll("#queue-list li, #ticket-thread li").length })`);

    await open("tok-eve");
    assert.deepEqual(await shown(), { note: "The support queue is for Yoke's customer success group, and your account isn't in it.", queue: false, ticket: false, items: 0 });
    await evaluate(`location.hash = "#t${waiting}"`);
    await sleep(200);
    assert.deepEqual(await shown(), { note: "The support queue is for Yoke's customer success group, and your account isn't in it.", queue: false, ticket: false, items: 0 }, "a ticket link shows nothing either");

    await open();
    assert.equal((await shown()).note, "Sign in with your Yoke account, then open yoke.is/admin again.");
    assert.equal(await evaluate(`document.querySelector("#admin-status a").getAttribute("href")`), "/sign-in#log-in");

    await open("tok-mark");
    assert.deepEqual(await shown(), { note: "2 tickets, 1 needing a reply", queue: true, ticket: false, items: 2 });
    assert.deepEqual(await evaluate(`[...document.querySelectorAll("#queue-list a")].map((a) => a.textContent)`),
      [`#${waiting} Cannot sign in`, `#${answered} Billing question`]);
    assert.equal(await evaluate(`document.querySelector("#queue-list li").className`), "is-waiting");
    // What each row's time means: how long it has waited for a reply, or when it last changed.
    const when = (iso) => evaluate(`new Date("${iso}").toLocaleString()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll("#queue-list .who")].map((e) => e.textContent)`), [
      `Bug · Needs a reply · cannotsignin@example.com · waiting since ${await when("2026-12-18T10:00:00.000Z")}`,
      `Waiting on the person · billingquestion@example.com · last change ${await when("2026-12-01T10:00:00.000Z")}`,
    ]);

    await evaluate(`document.querySelector("#queue-list a").click()`);
    await until(`!document.getElementById("ticket").hidden`, "the ticket");
    assert.equal(await evaluate(`document.getElementById("ticket-subject").textContent`), `#${waiting} Cannot sign in`);
    assert.equal(await evaluate(`document.getElementById("ticket-meta").textContent.startsWith("Bug · cannotsignin@example.com")`), true);
    assert.equal(await evaluate(`document.querySelector("#status-form select").value`), "awaiting_support");
    await evaluate(`document.querySelector("#reply-form textarea").value = "<b>Try again</b> now"; document.getElementById("reply-form").requestSubmit()`);
    await until(`document.querySelectorAll("#ticket-thread li").length === 2`, "the reply");
    assert.equal(await evaluate(`document.getElementById("ticket-status").textContent`), "Sent, and emailed to the person.");
    assert.match(await evaluate(`document.querySelectorAll("#ticket-thread li")[1].textContent`), /^Yoke \(Mark\) · .*<b>Try again<\/b> now$/, "ticket text shows as text");
    assert.equal(await evaluate(`document.querySelector("#ticket-thread b")`), null);
    assert.equal(await evaluate(`document.querySelector("#status-form select").value`), "awaiting_user");
    assert.deepEqual({ ...s.db.prepare("SELECT role, author FROM ticket_messages WHERE ticket_id = ?1 ORDER BY id DESC").get(waiting) }, { role: "admin", author: mark });
    assert.deepEqual(s.sent.at(-1).to, ["cannotsignin@example.com"]);

    await evaluate(`document.querySelector("#status-form select").value = "resolved"; document.getElementById("status-form").requestSubmit()`);
    await until(`document.getElementById("ticket-status").textContent === "Status: Resolved."`, "the status change");
    assert.equal(s.db.prepare("SELECT status FROM tickets WHERE id = ?1").get(waiting).status, "resolved");

    await evaluate(`document.getElementById("ticket-back").click()`);
    await until(`!document.getElementById("queue").hidden`, "the queue");
    assert.equal((await shown()).note, "1 ticket, 0 needing a reply");
    await evaluate(`const v = document.getElementById("queue-view"); v.value = "resolved"; v.dispatchEvent(new Event("change"))`);
    await until(`document.querySelectorAll("#queue-list li").length === 2`, "the resolved view");

    // Removed from the group while the page is open: the next call is refused and the page empties.
    s.db.prepare("DELETE FROM cs_members WHERE handle = ?1").run(mark);
    await evaluate(`location.hash = "#t${answered}"`);
    await until(`document.getElementById("admin-status").textContent.includes("customer success group")`, "the refusal");
    assert.deepEqual(await shown(), { note: "The support queue is for Yoke's customer success group, and your account isn't in it.", queue: false, ticket: false, items: 0 });

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    s.db.prepare("INSERT INTO cs_members (handle, issuer, user_id, name, added_at) VALUES (?1, 'https://clerk.yoke.is', 'user_mark', 'Mark', '2026-12-21')").run(mark);
    await open("tok-mark");
    await evaluate(`location.hash = "#t${answered}"`);
    await until(`!document.getElementById("ticket").hidden`, "the ticket on a phone");
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");
    assert.deepEqual(errors, []);
  }, page);
});

test("admin page: a draft and a reply stay with the ticket on screen; a brief outage keeps the page", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  await s.addMember("user_mark", "Mark");
  const a = await s.ticket("First", { at: "2026-12-10T10:00:00.000Z" });
  const b = await s.ticket("Second", { at: "2026-12-11T10:00:00.000Z" });
  // While held, GETs of that ticket wait for release().
  let held = null, release = () => {}, waiting = 0;
  const hold = (id) => { let go; const gate = new Promise((r) => { go = r; }); held = { path: `/api/support/tickets/${id}`, gate }; release = () => { held = null; go(); }; };
  const page = async (req) => {
    const path = new URL(req.url).pathname;
    if (held && req.method === "GET" && path === held.path) { const { gate } = held; waiting++; await gate; waiting--; }
    return worker.fetch(req, path === "/admin" ? pageEnv : s.env, s.ctx);
  };
  const replies = (id) => s.db.prepare("SELECT body FROM ticket_messages WHERE ticket_id = ?1 AND role = 'admin' ORDER BY id").all(id).map((m) => m.body);

  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
    const poll = async (check, what) => {
      for (let n = 0; n < 250; n++) { if (await check()) return; await sleep(20); }
      assert.fail(`timed out waiting for ${what}`);
    };
    const subject = () => evaluate(`document.getElementById("ticket").hidden ? "" : document.getElementById("ticket-subject").textContent`);
    const go = (id) => evaluate(`location.hash = "#t${id}"`);
    const opened = (id) => poll(async () => (await subject()).startsWith(`#${id} `), `ticket ${id}`);
    const box = () => evaluate(`document.querySelector("#reply-form textarea").value`);
    const type = (text) => evaluate(`document.querySelector("#reply-form textarea").value = ${JSON.stringify(text)}`);
    const submit = () => evaluate(`document.getElementById("reply-form").requestSubmit()`);

    await send("Page.navigate", { url: `${origin}/admin?as=tok-mark` });
    await poll(() => evaluate(`document.querySelectorAll("#queue-list li").length === 2`), "the queue");

    await go(a); await opened(a);
    await type("First draft");
    await go(b); await opened(b);
    assert.equal(await box(), "", "the reply box is clear for the next ticket");
    await go(a); await opened(a);
    assert.equal(await box(), "First draft", "and is kept for its own");

    // The second ticket is still loading, so the first is on screen: the reply goes to the first.
    hold(b);
    await go(b);
    await poll(async () => waiting === 1, "the held request");
    await submit();
    await poll(async () => replies(a).length + replies(b).length === 1, "the reply");
    assert.deepEqual([replies(a), replies(b)], [["First draft"], []]);
    release();
    await opened(b);
    assert.equal(await box(), "");

    // A slow answer for a ticket the member has since left doesn't replace the one they opened after it.
    hold(a);
    await go(a);
    await poll(async () => waiting === 1, "the held request");
    await evaluate(`location.hash = ""`);
    await poll(() => evaluate(`!document.getElementById("queue").hidden`), "the queue");
    await go(b); await opened(b);
    release();
    await sleep(200);
    assert.ok((await subject()).startsWith(`#${b} `), "the late answer is dropped");

    // A brief outage: the ticket and the typed reply stay, and sending again works.
    await type("Still here");
    await evaluate(`window.testToken = "tok-down"`);
    await submit();
    await poll(() => evaluate(`document.getElementById("ticket-status").textContent === "Couldn't send the reply. Try again."`), "the error");
    assert.ok((await subject()).startsWith(`#${b} `));
    assert.equal(await box(), "Still here");
    await evaluate(`window.testToken = undefined`);
    await submit();
    await poll(async () => replies(b).length === 1, "the retry");
    await poll(async () => (await box()) === "", "the box to clear");

    // Signed out in another tab: the ticket goes, and the page offers sign-in.
    await evaluate(`window.testToken = null`);
    await type("x");
    await submit();
    await poll(() => evaluate(`!!document.querySelector("#admin-status a[href='/sign-in#log-in']")`), "the sign-in link");
    assert.equal(await subject(), "");
    assert.equal(await evaluate(`document.querySelectorAll("#ticket-thread li").length`), 0);
    assert.deepEqual(errors, []);
  }, page);
});

test("admin page: Load more reaches every ticket in a long view", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  await s.addMember("user_mark", "Mark");
  const total = QUEUE_PAGE * 2 + 5;
  const insert = s.db.prepare("INSERT INTO tickets (token, email, subject, ip_hash, created_at, updated_at) VALUES (?1, 'a@example.com', 's', 'h', ?2, ?2)");
  for (let i = 0; i < total; i++) insert.run(`t${i}`, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString());
  await s.ticket("Old one", { status: "resolved", at: "2025-11-01T10:00:00.000Z" });
  let gate = null; // while set, a request for more than one page waits for it
  let asked = 0;
  const page = async (req) => {
    const url = new URL(req.url);
    if (Number(url.searchParams.get("pages")) > 1) { asked++; await gate; }
    return worker.fetch(req, url.pathname === "/admin" ? pageEnv : s.env, s.ctx);
  };

  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
    const poll = async (check, what) => {
      for (let n = 0; n < 250; n++) { if (await check()) return; await sleep(20); }
      assert.fail(`timed out waiting for ${what}`);
    };
    const ids = () => evaluate(`[...document.querySelectorAll("#queue-list a")].map((a) => Number(a.hash.slice(2)))`);
    const listed = (n) => poll(async () => (await ids()).length === n, `${n} tickets`);
    const note = () => evaluate(`document.getElementById("admin-status").textContent`);
    const button = () => evaluate(`(({ hidden, disabled, offsetHeight }) => ({ hidden, disabled, seen: offsetHeight > 0 }))(document.getElementById("queue-more"))`);
    const click = () => evaluate(`document.getElementById("queue-more").click()`);
    const show = (v) => evaluate(`(() => { const e = document.getElementById("queue-view"); e.value = "${v}"; e.dispatchEvent(new Event("change")); })()`);

    await send("Page.navigate", { url: `${origin}/admin?as=tok-mark` });
    await listed(QUEUE_PAGE);
    assert.equal(await note(), `${QUEUE_PAGE}+ tickets, ${QUEUE_PAGE} needing a reply`);
    assert.deepEqual(await button(), { hidden: false, disabled: false, seen: true });

    // An outage keeps the list and says so by the button; asking again works.
    await evaluate(`window.testToken = "tok-down"`);
    await click();
    await poll(() => evaluate(`document.getElementById("queue-status").textContent === "Couldn't load more tickets. Try again."`), "the error");
    assert.equal((await ids()).length, QUEUE_PAGE);
    await evaluate(`window.testToken = undefined`);

    // Meanwhile the first two tickets are answered, so they belong at the end, and the resolved one is opened
    // again by a new message, so it belongs before others already on screen: each shows once, in place.
    await addMessage(s.env, { id: 1 }, "admin", "Answered", new Date("2026-02-01T10:00:00.000Z"));
    await addMessage(s.env, { id: 2 }, "admin", "Answered", new Date("2026-02-02T10:00:00.000Z"));
    await addMessage(s.env, { id: total + 1 }, "user", "Broken again", new Date("2025-11-02T10:00:00.000Z"));
    await click();
    await listed(QUEUE_PAGE * 2);
    assert.equal(await evaluate(`document.getElementById("queue-status").textContent`), "");
    assert.equal(await evaluate(`document.activeElement.hash`), `#t${QUEUE_PAGE + 1}`, "focus goes to the first ticket added");
    await click();
    await listed(total + 1);
    const all = [total + 1, ...Array.from({ length: total - 2 }, (_, i) => i + 3), 1, 2];
    assert.deepEqual(await ids(), all);
    assert.equal(await note(), `${total + 1} tickets, ${total - 1} needing a reply`);
    assert.deepEqual(await button(), { hidden: true, disabled: false, seen: false });

    // Back from a ticket, everything loaded before is still there.
    await evaluate(`location.hash = "#t300"`);
    await poll(() => evaluate(`!document.getElementById("ticket").hidden`), "the ticket");
    await evaluate(`document.getElementById("ticket-back").click()`);
    await poll(() => evaluate(`!document.getElementById("queue").hidden`), "the queue");
    assert.deepEqual(await ids(), all);
    await s.req(`/api/support/tickets/${total + 1}`, { method: "PATCH", token: "tok-mark", body: { status: "resolved" } });

    // Another view starts at one page, and a page that arrives after the view changed isn't added to it.
    await show("awaiting_support");
    await listed(QUEUE_PAGE);
    await evaluate(`(() => {
      const real = window.fetch;
      window.answers = 0;
      window.fetch = async (...args) => {
        const r = await real(...args), json = r.json.bind(r);
        r.json = async () => { const body = await json(); window.answers++; return body; };
        return r;
      };
    })()`);
    let release;
    gate = new Promise((r) => { release = r; });
    const before = asked;
    await click();
    await poll(async () => asked === before + 1, "the held request");
    await show("resolved");
    await listed(1);
    assert.equal(await evaluate(`window.answers`), 1, "the late page is still held");
    release();
    await poll(() => evaluate(`window.answers === 2`), "the late page");
    assert.equal((await ids()).length, 1);
    assert.equal(await note(), "1 ticket");
    assert.equal((await button()).hidden, true);

    // A view that can't be loaded offers no more of itself.
    await show("awaiting_support");
    await listed(QUEUE_PAGE);
    await evaluate(`window.testToken = "tok-down"`);
    await show("awaiting_user");
    await poll(async () => (await note()) === "Couldn't load the queue. Try again.", "the failed view");
    assert.equal((await button()).hidden, true);
    assert.deepEqual(errors, []);
  }, page);
});
