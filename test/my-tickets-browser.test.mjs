// yoke.is/support/mine in headless Chrome against the real Worker: a stand-in for Clerk signs the page in
// as the account named in ?as= (none can be reached for ?as=offline), and the fake Identity entrypoint (test/support-env.mjs) says who that is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { setup } from "./support-env.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the support pages' checks");

const CLERK = `(() => {
  const as = new URLSearchParams(location.search).get("as");
  window.Clerk = { load: async () => {}, session: as ? { getToken: async () => { if (as === "offline") throw new Error("network"); return as; } } : null };
})()`;

test("your tickets page: each person sees only their own tickets and each one's status", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  const page = (req) => worker.fetch(req, new URL(req.url).pathname.startsWith("/support/mine") ? pageEnv : s.env, s.ctx);
  const post = async (subject, email, token) =>
    (await s.req("/api/tickets", { method: "POST", token, body: { email, subject, message: "Hi" } })).body;
  const mine = await post("<b>Can't</b> sign in", "typed@example.com", "tok-mark");
  const old = await post("Older one", "mark@example.com", undefined);
  const dros = await post("Dro's ticket", "dro@example.com", "tok-dro");
  s.db.prepare("UPDATE tickets SET type = 'bug' WHERE id = ?1").run(dros.number);
  s.db.prepare("UPDATE tickets SET status = 'awaiting_user', updated_at = '2030-01-02T00:00:00.000Z' WHERE id = ?1").run(mine.number);
  s.db.prepare("UPDATE tickets SET status = 'resolved', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = ?1").run(old.number);

  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
    const open = async (as) => {
      await send("Page.navigate", { url: `${origin}/support/mine${as === undefined ? "" : `?as=${as}`}` });
      for (let n = 0; n < 250; n++) {
        if (await evaluate(`document.readyState === "complete" && document.getElementById("mine-status").textContent !== "Loading…"`)) break;
        await sleep(20);
      }
      return evaluate(`({ note: document.getElementById("mine-status").textContent,
        items: [...document.querySelectorAll("#mine-list li")].map((li) => [li.querySelector("a").textContent, li.querySelector("a").getAttribute("href"), li.querySelector(".who").textContent.split(" · ")[0]]) })`);
    };

    assert.deepEqual(await open("tok-mark"), { note: "2 tickets", items: [
      [`#${mine.number} <b>Can't</b> sign in`, mine.url, "We replied"],
      [`#${old.number} Older one`, old.url, "Resolved"],
    ] });
    assert.equal(await evaluate(`document.querySelector("#mine-list b")`), null, "ticket text shows as text");
    assert.deepEqual(await evaluate(`[...document.querySelectorAll("#mine-list .who")].map((m) => m.textContent.endsWith(" · opened without signing in"))`), [false, true],
      "only the ticket matched by address says it was opened signed out");
    assert.deepEqual(await open("tok-dro"), { note: "1 ticket", items: [[`#${mine.number + 2} Dro's ticket`, (await s.req("/api/support/my-tickets", { token: "tok-dro" })).body.tickets[0].url, "Bug"]] });
    assert.match(await evaluate(`document.querySelector("#mine-list .who").textContent`), /^Bug · Waiting on us · last change /);
    assert.deepEqual(await open("tok-eve"), { note: "You have no tickets.", items: [] });
    assert.deepEqual(await open(), { note: "Sign in with your Yoke account to see your tickets. A ticket's own link opens it without signing in.", items: [] });
    assert.equal(await evaluate(`document.querySelector("#mine-status a").getAttribute("href")`), "/sign-in#log-in");
    assert.deepEqual(await open("tok-down"), { note: "Your tickets can't be shown right now. Try again in a minute.", items: [] });
    assert.deepEqual(await open("offline"), { note: "Your tickets can't be shown right now. Try again in a minute.", items: [] }, "a signed-in person isn't told to sign in");

    // Replace link asks first, and Cancel leaves the link alone.
    await open("tok-mark");
    const row = `[...document.querySelectorAll("#mine-list li")].at(-1)`;
    const press = (name) => evaluate(`[...${row}.querySelectorAll("button")].find((b) => b.textContent === ${JSON.stringify(name)}).click()`);
    const read = () => evaluate(`({ href: ${row}.querySelector("a").getAttribute("href"), words: ${row}.querySelector(".replace-link p")?.textContent ?? "", buttons: [...${row}.querySelectorAll("button")].map((b) => b.textContent) })`);
    const settled = async () => {
      for (let n = 0; n < 250 && /^Replacing/.test((await read()).words); n++) await sleep(20);
      return read();
    };
    const opens = async (url) => (await s.req("/api/tickets/thread", { headers: { "x-ticket-token": url.split("#")[1] } })).status;
    assert.deepEqual(await read(), { href: old.url, words: "", buttons: ["Replace link"] });
    assert.equal(await evaluate(`${row}.querySelector("button").getAttribute("aria-label")`), `Replace link of ticket #${old.number}`);
    await evaluate(`void (window.warned = ${row}.querySelector("[role=status]"))`);
    await press("Replace link");
    assert.deepEqual((await read()).buttons, ["Cancel", "Replace link"]);
    assert.ok(await evaluate(`window.warned === ${row}.querySelector("[role=status]") && [...${row}.querySelectorAll("button")].every((b) => document.getElementById(b.getAttribute("aria-describedby")) === window.warned)`),
      "the warning is announced: its status line was there before the press, and both buttons point to it");
    await press("Cancel");
    assert.deepEqual(await read(), { href: old.url, words: "", buttons: ["Replace link"] });
    assert.equal(await opens(old.url), 200);
    await press("Replace link");
    await press("Replace link");
    const after = await settled();
    assert.equal(after.words, "Done. The old link no longer works; this ticket now opens with its new one.");
    assert.notEqual(after.href, old.url);
    assert.deepEqual([await opens(old.url), await opens(after.href)], [404, 200]);
    // A lost answer doesn't claim the old link still works.
    await open("tok-mark");
    await evaluate(`window.fetch = async () => { throw new Error("network"); }`);
    await press("Replace link");
    await press("Replace link");
    assert.match((await settled()).words, /^We couldn't tell whether the link was replaced/);

    const linkPage = async (url) => {
      const { pathname, hash } = new URL(url);
      await send("Page.navigate", { url: `${origin}${pathname}index.html?t=${hash.slice(1, 9)}${hash}` });
      for (let n = 0; n < 250 && !(await evaluate(`document.querySelectorAll("#ticket-thread li").length`)); n++) await sleep(20);
      return evaluate(`document.getElementById("ticket-meta").textContent.split(" · ")[0]`);
    };
    assert.equal(await linkPage(dros.url), `Bug #${dros.number}`);
    assert.equal(await linkPage(mine.url), `Ticket #${mine.number}`);

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await open("tok-mark");
    await press("Replace link");
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");
    assert.deepEqual(errors, []);
  }, page);
});

test("replace link: a second press meant for the button just pressed never answers the question or opens a ticket", { skip: !chromePath, timeout: 180000 }, async () => {
  const s = setup();
  const pageEnv = { ...s.env, TRUSTED_ISSUERS: "" };
  const page = (req) => worker.fetch(req, new URL(req.url).pathname.startsWith("/support/mine") ? pageEnv : s.env, s.ctx);
  for (let n = 1; n <= 12; n++) {
    await s.req("/api/tickets", { method: "POST", token: "tok-mark", body: { email: "mark@example.com", subject: `Ticket ${n}`, message: "Hi" } });
    s.db.prepare("UPDATE tickets SET ip_hash = ?1").run(`h${n}`);
  }
  const tokens = () => s.db.prepare("SELECT token FROM tickets ORDER BY id").all().map((t) => t.token);
  const before = tokens();
  assert.equal(before.length, 12);
  const QUESTION = "Make a new link? The old one stops working for everyone, also in Yoke and in emails you already have.";

  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLERK });
    const open = async () => {
      await send("Page.navigate", { url: `${origin}/support/mine?as=tok-mark` });
      for (let n = 0; n < 250; n++) {
        if (await evaluate(`document.readyState === "complete" && document.querySelectorAll("#mine-list li").length === 12`)) return;
        await sleep(20);
      }
      assert.fail("the tickets never showed");
    };
    const mouse = async ({ x, y }, clickCount) => {
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount });
    };
    const read = (row) => evaluate(`(() => { const li = document.querySelectorAll("#mine-list li")[${row}]; return li && {
      at: location.pathname, words: li.querySelector(".replace-link p").textContent, buttons: [...li.querySelectorAll("button")].map((b) => b.textContent),
      focus: li.contains(document.activeElement) ? document.activeElement.textContent : null }; })()`);
    const asked = { at: "/support/mine", words: QUESTION, buttons: ["Cancel", "Replace link"], focus: "Cancel" };
    const resting = { at: "/support/mine", words: "", buttons: ["Replace link"], focus: "Replace link" };
    const button = (row) => evaluate(`(() => { const r = document.querySelectorAll("#mine-list li")[${row}].querySelector("button").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    // Where to press on the row's first button, its corners included, as it stands now.
    const POINTS = [[.03, .05], [.97, .05], [.5, .5], [.03, .95], [.97, .95]];
    const at = async (row, [across, down]) => {
      const r = await button(row);
      return { x: r.x + r.w * across, y: r.y + r.h * down };
    };

    // Each with the button so far above the window's bottom edge, where the question may need the page to
    // scroll. Enlarged text (the root size, in px) leaves little room for two answers side by side.
    for (const [width, height, text, ups] of [[1280, 860, 16, [430, 0]], [390, 844, 16, [420, 0]], [390, 844, 32, [240, 0]], [320, 568, 24, [200, 160]]]) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
      const start = async () => {
        await open();
        await evaluate(`void (document.documentElement.style.fontSize = "${text}px")`);
      };
      for (const point of POINTS) for (const second of [2, 1]) {
        const how = `${width}px, text ${text}px, point ${point}, ${second === 2 ? "double click" : "slower second press"}`;
        for (const up of ups) {
          const what = `${how}, ${up}px up`;
          await start();
          const { y, h } = await button(5);
          await evaluate(`scrollBy({ top: ${y + h + up - height}, behavior: "instant" })`);
          const press = await at(5, point);
          await mouse(press, 1);
          assert.deepEqual(await read(5), asked, `${what}: asks`);
          assert.ok(await evaluate(`(() => { const r = document.querySelectorAll("#mine-list li")[5].querySelector(".replace-link p").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`), `${what}: the question is in view`);
          await mouse(press, second);
          // A slower press can only be the safe answer, or land on the question, which takes the focus off the button.
          const then = await read(5);
          if (second === 2 || then?.words) assert.deepEqual({ ...then, focus: "Cancel" }, asked, what);
          else assert.deepEqual(then, resting, what);
        }
        // Cancel with the page at its end, where losing the question's height would move every row down.
        await start();
        await mouse(await evaluate(`(() => { const b = document.querySelectorAll("#mine-list li")[11].querySelector("button"); b.scrollIntoView({ block: "center", behavior: "instant" }); const r = b.getBoundingClientRect(); return { x: r.left + 5, y: r.top + 5 }; })()`), 1);
        await evaluate(`scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" })`);
        const cancel = await at(11, point);
        await mouse(cancel, 1);
        assert.deepEqual(await read(11), resting, `${how}: Cancel`);
        await mouse(cancel, second);
        assert.deepEqual(await read(11), second === 2 ? resting : asked, `${how}: a second press on Cancel`);
      }
    }
    // The answer that replaces the link ignores the second click of a double click too, wherever that began.
    await open();
    await evaluate(`document.querySelectorAll("#mine-list li")[5].querySelector("button").scrollIntoView({ block: "center", behavior: "instant" })`);
    await mouse(await at(5, [.5, .5]), 1);
    const yes = await evaluate(`(() => { const r = document.querySelectorAll("#mine-list li")[5].querySelectorAll("button")[1].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await mouse(yes, 2);
    await sleep(100);
    assert.deepEqual(await read(5), { ...asked, focus: "Replace link" });
    assert.deepEqual(tokens(), before, "no link was replaced");
    // A single press on it does replace that ticket's link, once, and the focus goes back to the button.
    await mouse(yes, 1);
    for (let n = 0; n < 250 && !/^Done/.test((await read(5)).words); n++) await sleep(20);
    assert.deepEqual(await read(5), { ...resting, words: "Done. The old link no longer works; this ticket now opens with its new one." });
    assert.equal(tokens().filter((t, i) => t !== before[i]).length, 1);
    assert.deepEqual(errors, []);
  }, page);
});
