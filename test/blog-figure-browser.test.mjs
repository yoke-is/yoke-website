import { test } from "node:test";
import assert from "node:assert/strict";
import { withBrowser, chromePath } from "./browser.mjs";

if (process.env.CI && !chromePath) throw new Error("CI requires Chrome for the blog figure checks");

// How a figure is drawn inside `box`: the CSS zoom on it, its scale, its full-size height, and the space
// left between the drawing and the box's right and bottom edges, all in px.
const measure = (box) => `(() => {
  const outer = document.querySelector('${box}'), host = outer.querySelector('.demo-host');
  const at = outer.getBoundingClientRect(), frame = host.shadowRoot.querySelector('.yk-frame').getBoundingClientRect(), scale = frame.width / 940;
  return { zoom: host.currentCSSZoom, scale: +scale.toFixed(2), tall: Math.round(frame.height / scale),
    right: Math.round(at.right - frame.right), below: Math.round(at.bottom - frame.bottom), scrolls: outer.scrollHeight > outer.clientHeight };
})()`;

// WebKit keeps text that CSS zoom shrinks at 9px or more, so it outgrew these figures. Chrome has no such
// minimum and draws them right either way, so this checks what WebKit needs: no zoom, only a transform.
test("blog: a figure is scaled down without CSS zoom, in a box that fits it, beside the text and in the phone and tablet dialogs", { skip: !chromePath, timeout: 60000 }, async () => {
  await withBrowser(async ({ origin, send, evaluate, sleep }) => {
    for (const [width, scale] of [[390, .37], [700, .5]]) {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: `${origin}/blog/why-im-building-yoke` });
      const ready = `location.pathname.startsWith("/blog/") && document.readyState === "complete" && document.querySelectorAll(".demo-host").length === 4
        && [...document.querySelectorAll(".demo-host")].every((host) => [...host.shadowRoot.querySelectorAll("link")].every((link) => link.sheet))`;
      for (let n = 0; n < 200 && !(await evaluate(ready)); n++) await sleep(30);
      assert.ok(await evaluate(ready), "the figures loaded");
      for (const [name, tall] of [["board", 574], ["attention", 302]]) {
        // The 300px drawing starts inside the 300px box's 1px border, so it ends 1px past the box, which clips it.
        assert.deepEqual(await evaluate(measure(`[data-figure="figure-${name}"] + .blog-figure-thumb`)),
          { zoom: 1, scale: .32, tall, right: -1, below: 1, scrolls: false }, `${name} beside the text at ${width}px`);
        await evaluate(`document.querySelector('[data-figure="figure-${name}"]').click(); document.getAnimations().forEach((a) => a.finish())`);
        const { right, ...large } = await evaluate(measure(`#figure-${name} .blog-modal-body`));
        assert.deepEqual(large, { zoom: 1, scale, tall, below: 0, scrolls: false }, `${name} in the dialog at ${width}px`);
        assert.ok(right >= 0, `${name} isn't cut off in the dialog at ${width}px`);
        await evaluate(`document.getElementById("figure-${name}").close()`);
      }
    }
  });
});
