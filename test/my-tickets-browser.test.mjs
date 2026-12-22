// yoke.is/support/mine in headless Chrome against the real Worker: a stand-in for Clerk signs the page in
// as the account named in ?as=, and the fake Identity entrypoint (test/support-env.mjs) says who that is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { setup } from "./support-env.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the support pages' checks");

const CLERK = `(() => {
  const as = new URLSearchParams(location.search).get("as");
  window.Clerk = { load: async () => {}, session: as ? { getToken: async () => as } : null };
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
    assert.equal(await evaluate(`document.querySelector("#mine-status a").getAttribute("href")`), "/sign-in");
    assert.deepEqual(await open("tok-down"), { note: "Your tickets can't be shown right now. Try again in a minute.", items: [] });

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
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");
    assert.deepEqual(errors, []);
  }, page);
});
