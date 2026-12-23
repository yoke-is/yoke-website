// yoke.is/support/t in headless Chrome against the real Worker: replacing a ticket's secret link.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { withBrowser, chromePath } from "./browser.mjs";
import worker from "../src/worker.js";
import { setup } from "./support-env.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the ticket page's checks");

test("ticket page: Replace link says when it failed, then ends the old link and the emailed one opens", { skip: !chromePath, timeout: 60000 }, async () => {
  const s = setup();
  const { token } = (await s.req("/api/tickets", { method: "POST", body: { email: "pat@example.com", subject: "Crash on open", message: "It crashed." } })).body;
  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    const until = async (expression) => {
      for (let n = 0; n < 250; n++) {
        if (await evaluate(expression)) return;
        await sleep(20);
      }
      assert.fail(`never true: ${expression}`);
    };
    const open = async (t) => {
      await send("Page.navigate", { url: "about:blank" });
      await send("Page.navigate", { url: `${origin}/support/t/index.html#${t}` });
      await until(`document.readyState === "complete" && document.getElementById("ticket-meta").textContent !== "Loading…"`);
    };
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      await sleep(500);
      writeFileSync(`${process.env.SHOT_DIR}/${name}.png`, Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
    };
    const shown = (id) => evaluate(`document.getElementById("${id}").checkVisibility()`);
    const press = `document.querySelector("#replace-link button").click()`;
    const status = `document.getElementById("replace-status").textContent`;

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await open(token);
    assert.equal(await evaluate(`document.querySelector("#replace-link button").checkVisibility()`), false, "the button waits behind its explanation");
    await evaluate(`document.querySelector("#replace-link summary").click()`);
    await evaluate(`document.getElementById("replace-link").scrollIntoView({ block: "center" })`);
    await shot("open");
    assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, "no sideways scroll at 390px");

    const working = globalThis.fetch;
    globalThis.fetch = async (url, init) => (String(url).startsWith("https://api.resend.com/") ? new Response("{}", { status: 500 }) : working(url, init));
    await evaluate(press);
    await until(`${status} === "We couldn't email you a new link, so this one still works. Try again in a few minutes."`);
    assert.equal(await shown("reply-form"), true);

    globalThis.fetch = working;
    await evaluate(press);
    await until(`${status} === "Link replaced. We emailed the new one to the address on this ticket."`);
    assert.deepEqual([await shown("reply-form"), await shown("replace-link"), await shown("link-note")], [false, false, false], "nothing on the page offers the old link");
    assert.equal(await evaluate(`document.activeElement.id`), "replace-status");
    assert.equal(await evaluate(`document.getElementById("ticket-meta").textContent`), "This page's link no longer works.");
    await shot("replaced");

    await open(token);
    assert.equal(await evaluate(`document.getElementById("ticket-meta").textContent`),
      "This ticket link doesn't work. Check that you copied the whole link. If it was replaced, use the one in our newest email.");
    assert.equal(await evaluate(`document.querySelectorAll("#ticket-thread li").length`), 0);
    assert.equal(await shown("replace-link"), false);
    await open(/\/support\/t\/#([0-9a-f]{48})/.exec(s.sent.at(-1).text)[1]);
    assert.equal(await evaluate(`document.getElementById("ticket-title").textContent`), "Crash on open");
    assert.deepEqual(errors, []);
  }, (req) => worker.fetch(req, s.env, s.ctx));
});
