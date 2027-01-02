// Run: node --test test/*.test.mjs — the home page's live app demo (public/hero-demo.js, hero-demo.css).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (p) => readFile(new URL(`../public/${p}`, import.meta.url), "utf8");
const html = await read("index.html");
const js = await read("hero-demo.js");
const css = await read("hero-demo.css");

test("hero demo: both heroes load it into their #app-demo slot, shown once filled", async () => {
  const features = await read("features.html");
  for (const page of [html, features]) {
    assert.equal((page.match(/id="app-demo"/g) || []).length, 1);
    assert.match(page, /<script src="\/hero-demo.js" defer><\/script>/);
  }
  assert.match(js, /document\.getElementById\("app-demo"\)/);
  assert.ok(js.indexOf('host.classList.add("is-live")') > js.indexOf("root.innerHTML"), "is-live only once the demo is built");
  assert.match(js, /if \(host\.shadowRoot\) return;/, "a second run leaves a drawn demo alone");
  assert.match(js, /if \(!host\.attachShadow\) return giveUp\(\);/);
  assert.match(js, /stop = \(\) => \{ paused = true; cancelAnimationFrame\(raf\); \};/, "a failed build stops the loop");
  assert.match(js, /\} catch \(e\) \{\s*giveUp\(\);/, "a failure gives the held space back");
  const site = await read("styles.css");
  // The slot hides while :empty, and a host with only a shadow root still matches :empty.
  assert.match(site, /\.hero-demo\.is-live \{\s*display: block;/);
  assert.ok(site.indexOf(".hero-demo.is-live") > site.indexOf(".hero-demo:empty { display: none"), "is-live comes after the :empty rule");
  const hold = site.match(/@media \(scripting: enabled\) \{\s*\.hero-demo:empty:not\(\.is-live, \.no-demo\) \{([^}]*)\}/)?.[1];
  assert.ok(hold, "the space is held while the script loads");
  for (const d of ["display: block", "box-sizing: content-box", "height: 0", "padding-bottom: calc(var(--hold-window) + 53.9px + var(--hold-wraps) + var(--hold-learn))", "--hold-learn: 41px"]) assert.ok(hold.includes(d), d);
  assert.match(site, /@media \(scripting: enabled\) and \(max-width: 600px\) \{ \.hero-demo:empty:not\(\.is-live, \.no-demo\) \{ --hold-learn: 61px; \} \}/, "phones hold the taller Learn more line");
  // Each 35.9px wrap is held below the demo width where the chapter row wraps. Those widths follow
  // from hero-demo.css: the fixed slots, the row's 18px gap, and the Pause button with its 16px gap.
  const wraps = (rule) => [...rule.matchAll(/clamp\(0px, \((\d+)px - 100%\) \* 1000, 35\.9px\)/g)].map((m) => Number(m[1]));
  const slots = [...css.matchAll(/^\.chapters li:nth-child\(\d+\) \{ width: (\d+)px; \}$/gm)].map((m) => Number(m[1]));
  assert.match(css, /\.chapters \{[^}]*gap: 4px 18px;/);
  assert.match(css, /\.under \{[^}]*gap: 16px;/);
  const pause = Number(css.match(/\.pause \{[^}]*width: (\d+)px;/)[1]);
  const lines = (width) => {
    let n = 1, line = -18;
    for (const w of slots) if (line + 18 + w <= width) line += 18 + w; else { n++; line = w; }
    return n;
  };
  const runs = [...new Set(slots.flatMap((_, i) => slots.slice(i).map((_, k) => slots.slice(i, i + k + 1).reduce((a, b) => a + b, 0) + 18 * k)))].sort((a, b) => a - b);
  const steps = [];
  for (let n = 1; n < slots.length; n++) steps.push(runs.find((w) => lines(w) <= n));
  assert.deepEqual(wraps(hold), steps.map((w) => w + pause + 16), "wraps beside the Pause button");
  const still = site.match(/@media \(scripting: enabled\) and \(prefers-reduced-motion: reduce\) \{ \.hero-demo:empty:not\(\.is-live, \.no-demo\) \{ (--hold-wraps: [^}]*) \} \}/)?.[1];
  assert.ok(still, "a reduced-motion rule sets its own wraps");
  assert.deepEqual(wraps(still), steps, "wraps under reduced motion, with no Pause button");
  // The window's height steps at the demo widths hero-demo.js picks its window by: 1120x660, 900x660
  // under 720px, 440x700 under 540px.
  assert.ok(hold.includes("--hold-window: 100% * 660 / 1120 + min(clamp(0px, (720px - 100%) * 1000, 100000px), 100% * (660 / 900 - 660 / 1120)) + min(clamp(0px, (540px - 100%) * 1000, 100000px), 100% * (700 / 440 - 660 / 900));"), "the window's held height");
  assert.match(js, /const phone = outer < 540;\s*const narrow = !phone && outer < 720;/);
  assert.match(js, /W = phone \? 440 : narrow \? 900 : 1120;\s*H = phone \? 700 : 660;/);
  assert.match(site, /\.hero-demo\.no-demo \{ display: none; \}/);
  assert.ok(hold.includes("animation: hero-demo-release 0s 8s forwards"), "the hold lets go if the script never runs");
  assert.match(site, /@keyframes hero-demo-release \{ to \{ display: none; \} \}/);
});

test("hero demo: drawn with the app's generated CSS inside a shadow root, then its own", () => {
  assert.match(js, /attachShadow\(\{ mode: "open" \}\)/);
  assert.match(js, /<link rel="stylesheet" href="\/app-ui.css"><link rel="stylesheet" href="\/deploy-demo.css"><link rel="stylesheet" href="\/hero-demo.css">/);
  assert.match(js, /class="yk hero-window"/);
});

test("hero demo: the story covers four tabs, Claude and Codex at once, and Memory credited to people", () => {
  for (const tab of ["chat", "board", "memory", "deploy"]) assert.match(js, new RegExp(`data-tab="${tab}"`));
  assert.match(js, /AGENT\("ranker", "Cl",/);
  assert.match(js, /AGENT\("tests", "Cx",/);
  assert.match(js, /class="mem-by">Powered by Sparkle/);
  assert.match(js, /remember\("[^"]+", "Lena Ortiz",/);
  assert.doesNotMatch(js, /data-ask|One question|Recommended:/, "no separate one-question chapter");
  const loop = Number(js.match(/const LOOP = (\d+);/)?.[1]);
  assert.ok(loop >= 30000 && loop <= 45000, `loop is ${loop} ms`);
  const last = Math.max(...[...js.matchAll(/^\s*\[(\d+), \(\) =>/gm)].map((m) => Number(m[1])));
  assert.ok(last < loop, "every step runs inside the loop");
});

test("hero demo: the app's bar is Discuss, Build, Ship and Use, Chat and Sketch are in Discuss's own bar, and Memory is in the sidebar", () => {
  const bar = js.match(/<div class="modes view-toggle" role="group" aria-label="View">([\s\S]*?)\n\s*<\/div>/)?.[1] ?? "";
  assert.match(bar, /<button[^>]*data-tab="board"[^>]*>\$\{icon\("build"\)\}<span class="view-word">Build<\/span><\/button>/);
  const words = [...bar.matchAll(/<span class="view-word">(\w+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(words, ["Discuss", "Build", "Ship", "Use"]);
  assert.match(js, /<section class="view view-chat">\n\s*<div class="sub-bar build-bar">[\s\S]*?aria-pressed="true">\$\{icon\("chat"\)\}Chat</);
  assert.doesNotMatch(js, /build-views|data-build/, "the bar before v0.1.35");
  assert.doesNotMatch(bar, /Memory/, "Memory left the bar");
  const rows = [...js.match(/<span class="grow"><\/span>([\s\S]*?)<div class="account">/)[1].matchAll(/<button type="button" class="add"[^>]*>(?:\$\{icon\("\w+"\)\})?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(rows, ["Inbox", "People", "Library", "Memory", "Search", "Help"], "the app's sidebar rows");
  assert.match(js, /data-tab="memory">\$\{icon\("memory"\)\}Memory<\/button>/);
  assert.match(js, /<div class="account"><span class="account-row"><span class="avatar" aria-hidden="true">P<\/span><span class="name">Priya Raman<\/span>/);
  assert.match(js, /if \(name === "memory"\) memory\.setAttribute\("aria-current", "page"\);/);
});

test("hero demo: chapters in DROdio's order, each linking to its section on /features", async () => {
  const chapters = [...js.matchAll(/^\s*\["([^"]+)", "(\/features#[\w-]+)", "[^"]+"\],$/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(chapters.map(([name]) => name), ["Multiplayer", "Talk to your swarm", "Human to agent handoff", "Agent swarm", "Set and track priorities", "Organizational memory", "Deploy what you built"]);
  const features = await read("features.html");
  for (const [name, href] of chapters) assert.match(features, new RegExp(`<section class="fband wrap[\\w -]*" id="${href.split("#")[1]}"`), `${name}: ${href} exists`);
  assert.match(js, /<p class="learn" data-learn hidden><span data-learn-note><\/span> <a data-more href="\/features">Learn more<\/a><\/p>/);
  const times = js.match(/const chapterTimes = \[([^\]]+)\];/)[1].split(",").map(Number);
  assert.equal(times.length, chapters.length, "every chapter can be sought");
  assert.deepEqual([...times].sort((a, b) => a - b), times);
  // Each chapter has its fixed slot, so the held height's wrap steps hold.
  const slots = [...css.matchAll(/^\.chapters li:nth-child\((\d+)\) \{ width: \d+px; \}$/gm)].map((m) => Number(m[1]));
  assert.deepEqual(slots, chapters.map((_, i) => i + 1), "one fixed-width slot per chapter");
});

test("hero demo: Talk to your swarm is voice first, like the app's composer", () => {
  assert.match(js, /data-mode="send"[^>]*>Send<\/button><button[^>]*data-mode="ptt"[^>]*><kbd class="talk-key">Fn<\/kbd> to talk<\/button><button[^>]*data-mode="speak"[^>]*>Speak<\/button>/);
  assert.match(js, /<div class="vc-listen" data-listen hidden><span class="vc-level">\$\{METER\}<\/span>/);
  assert.match(js, /const METER = "<i><\/i>"\.repeat\(32\);/, "the app's 32-bar meter");
  assert.match(js, /if \(b\.dataset\.mode === "speak" && m === "speak"\) b\.dataset\.mic = "live";/, "Speak lights amber while the mic is live");
  const from = js.search(/\[\d+, \(\) => \{\s*chapter\(1\);/), to = js.search(/\[\d+, \(\) => \{\s*chapter\(2\);/);
  assert.ok(from > 0, "a step starts chapter 1");
  assert.ok(to > from, "a later step starts chapter 2");
  const talk = js.slice(from, to);
  for (const step of ['mode("speak")', 'hear("hearing", "Hearing you")', 'hear("live", "Listening")', "draft(ASK.slice"]) assert.ok(talk.includes(step), step);
  assert.doesNotMatch(talk, /data-send"\)\.classList\.add\("press"\)/, "it sends on a pause, not a click");
  assert.equal((css.match(/\.hero-window \.vc-level i:nth-child\(\d+\) \{ --h: \d+px; --d: \d+ms; \}/g) || []).length, 32);
});

test("hero demo: Memory uses the app's header and filter labels", () => {
  assert.match(js, /class="mem-by">Powered by Sparkle/);
  assert.match(js, /<div class="modes mem-view-switch" role="group" aria-label="Memory view">.*<select class="mem-who-filter" aria-label="Created by"/);
  for (const label of ["Timeline", "Graph"]) assert.ok(js.includes(`>${label}</button>`));
});

test("hero demo: no Coming soon tags, like the pages around it", () => {
  assert.doesNotMatch(js, /class="soon"|Coming soon/i);
});

test("hero demo: still under reduced motion, pausable, and idle off screen", () => {
  assert.match(js, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  const gate = js.slice(js.indexOf("if (reduced) {"), js.indexOf("button.hidden = false"));
  assert.match(gate, /still\(\);\s*return;/, "reduced motion draws the still frame and returns before any animation starts");
  assert.match(gate, /motion\.addEventListener\("change", \(e\) => \{ if \(e\.matches\) \{ paused = true; still\(\); \} \}/, "turning it on later stops the loop");
  const still = js.slice(js.indexOf("const still = () => {"), js.indexOf("reset();\n  new ResizeObserver"));
  assert.match(still, /cancelAnimationFrame\(raf\)/);
  assert.match(still, /run\(STILL\)/);
  assert.match(js, /held = stage\.getAnimations\(\{ subtree: true \}\)\.filter\(\(a\) => a\.playState === "running"\);\s*for \(const a of held\) a\.pause\(\);/, "Pause freezes transitions and card slides too");
  assert.match(js, /a\.cancel\(\);\s*held = \[\];/, "the still frame leaves nothing held");
  assert.match(js, /for \(const a of held\) if \(a\.playState === "paused"\) a\.play\(\);/, "Play resumes only what Pause held, so finished fade-ins don't replay");
  assert.match(js, /new IntersectionObserver/);
  assert.match(js, /visibilitychange/);
  assert.match(js, /class="pause" hidden/);
  assert.doesNotMatch(js, /setInterval|setTimeout|<video|\.mp4|\.gif/);
  assert.match(css, /\.hero-window\.still \*[^{]*\{ animation: none !important; transition: none !important; \}/);
});

test("hero demo: CSP-safe (no inline style attributes) and compact pause-button corners", () => {
  assert.doesNotMatch(js, /style="/);
  assert.doesNotMatch(js, /setAttribute\("style"/);
  assert.match(css, /\.stage-box \{[^}]*border: 1px solid #15140f;/);
  assert.doesNotMatch(css.match(/\.stage-box \{[^}]*\}/)[0], /border-radius/);
  assert.match(css, /\.pause \{[^}]*border-radius: 4px;/);
  assert.doesNotMatch(js, /class="ask"|data-key="accept"/, "no invented board-overlay answer card");
});

// The steps reach into the window by selector; a renamed hook would throw mid-loop. Each one must exist.
test("hero demo: every hook the story uses exists in its markup", () => {
  const hooks = new Set();
  for (const [, sel] of js.matchAll(/(?:\$|querySelector|(?<![\w.])add)\("([^"$`]+)"[,)]/g)) hooks.add(sel);
  for (const [, list] of js.matchAll(/aim\(\[(.*?)\]\)/g)) for (const [, sel] of list.matchAll(/"([^"]+)"/g)) hooks.add(sel);
  assert.ok([...hooks].filter((h) => /[.[]/.test(h)).length >= 10, `found ${hooks.size} hooks`);
  for (const sel of hooks) {
    for (const part of sel.split(/\s+/)) {
      for (const [, attr, value] of part.matchAll(/\[([\w-]+)(?:=([\w-]+))?\]/g)) {
        const inTag = new RegExp(`<[a-z][\\w-]*(?:\\s+[\\w-]+(?:="[^"]*")?)*\\s+${attr}${value ? `="${value}"` : ""}(?=[\\s>=])`);
        assert.match(js, inTag, `${sel}: no element with ${attr}${value ? `="${value}"` : ""} in the markup`);
      }
      for (const [, cls] of part.matchAll(/\.([\w-]+)/g)) {
        assert.match(js, new RegExp(`class="[^"]*\\b${cls}\\b`), `${sel}: no element with class ${cls}`);
      }
    }
  }
  for (const [, id, col] of js.matchAll(/(?<![\w.])move\("([\w-]+)", "(\w+)"/g)) {
    assert.match(js, new RegExp(`card\\("${id}"`), `move: no card ${id}`);
    assert.match(js, new RegExp(`lane\\("${col}"`), `move: no lane ${col}`);
  }
  for (const [, agent] of js.matchAll(/(?<![\w.])now\("(\w+)"/g)) assert.match(js, new RegExp(`AGENT\\("${agent}"`), `now: no agent ${agent}`);
});

test("hero demo: steps run in time order", () => {
  assert.match(js, /STEPS\.sort\(\(a, b\) => a\[0\] - b\[0\]\);/);
  assert.match(js, /const frame = \(ts\) => \{\s*raf = requestAnimationFrame\(frame\);/, "the next frame is requested before steps run");
});

// Phones: the 900x660 window scaled to ~0.39 left 5px text. Under 540px of slot (a ~600px viewport) the
// window turns portrait, 440x700, with the agents panel under the current tab, so it scales to ~0.8.
test("hero demo: a portrait phone window under 540px, its held space matching", async () => {
  assert.match(js, /const phone = outer < 540;/);
  assert.match(js, /W = phone \? 440 : narrow \? 900 : 1120;/);
  assert.match(js, /H = phone \? 700 : 660;/);
  assert.match(js, /win\.classList\.toggle\("phone", phone\);/);
  assert.match(js, /const narrow = !phone && outer < 720;/);
  const phone = css.match(/^\.yk\.hero-window\.phone \{([^}]*)\}/m)?.[1];
  assert.ok(phone, "a phone layout rule");
  assert.match(phone, /grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(phone, /grid-template-rows: 48px minmax\(0, 1fr\) 236px;/, "the panel's row is fixed, so arriving agents don't resize the view");
  assert.match(css, /^\.hero-window\.phone \.panel \{[^}]*grid-row: 3;/m);
  assert.match(css, /^\.hero-window\.phone \.side \{ display: none; \}/m);
});
