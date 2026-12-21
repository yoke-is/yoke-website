import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the blog subscribe box checks");

// The static test server has no API, so the page's fetch is replaced with a recorder.
const stub = (status, body) => `(() => {
  window.__posts = [];
  window.fetch = async (url, init) => { window.__posts.push({ url: String(url), init }); return new Response(JSON.stringify(${JSON.stringify(body)}), { status: ${status}, headers: { "content-type": "application/json" } }); };
})()`;

test("blog subscribe box: submits in place, says what happens next, and fits a phone without overflowing", { skip: !chromePath, timeout: 30000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep, errors }) => {
    const open = async (path) => {
      await send("Page.navigate", { url: origin + path });
      for (let n = 0; n < 200; n++) { if (await evaluate(`document.readyState === "complete" && !!document.querySelector(".blog-subscribe")`)) break; await sleep(30); }
    };
    await open("/blog/why-im-building-yoke.html");
    await evaluate(stub(200, { ok: true, message: "Check your inbox for a link to confirm. Nothing else is sent until you do." }));
    await evaluate(`document.querySelector("#blog-email").value = "reader@example.com"; document.querySelector(".blog-subscribe").requestSubmit()`);
    for (let n = 0; n < 100 && !(await evaluate(`window.__posts.length`)); n++) await sleep(20);
    await sleep(50);
    const posted = await evaluate(`window.__posts.map((p) => ({ url: p.url, body: p.init.body }))`);
    assert.deepEqual(posted, [{ url: "/api/blog/subscribe", body: JSON.stringify({ email: "reader@example.com" }) }]);
    assert.equal(await evaluate(`location.pathname`), "/blog/why-im-building-yoke.html", "stays on the post");
    assert.match(await evaluate(`document.querySelector(".blog-subscribe-status").textContent`), /Check your inbox/);
    assert.equal(await evaluate(`document.querySelector(".blog-subscribe-status").className`), "blog-subscribe-status is-ok");

    await open("/blog.html");
    await evaluate(stub(429, { ok: false, error: "rate_limited" }));
    await evaluate(`document.querySelector("#blog-email").value = "reader@example.com"; document.querySelector(".blog-subscribe").requestSubmit()`);
    for (let n = 0; n < 100 && !(await evaluate(`document.querySelector(".blog-subscribe-status").textContent`)); n++) await sleep(20);
    assert.match(await evaluate(`document.querySelector(".blog-subscribe-status").textContent`), /too many attempts/);
    assert.equal(await evaluate(`document.querySelector(".blog-subscribe button").disabled`), false, "can try again");

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await open("/blog/why-im-building-yoke.html");
    const box = await evaluate(`(() => { const f = document.querySelector(".blog-subscribe").getBoundingClientRect(); return [...document.querySelectorAll(".blog-subscribe input, .blog-subscribe button")].map((n) => { const b = n.getBoundingClientRect(); return { right: b.right <= f.right + 0.5, width: b.width }; }); })()`);
    for (const c of box) assert.ok(c.right && c.width >= 80, `control fits inside the box at 390px: ${JSON.stringify(c)}`);
    assert.deepEqual(errors, []);
  });
});
