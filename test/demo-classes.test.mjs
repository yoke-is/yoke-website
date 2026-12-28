// Run: node --test test/demo-classes.test.mjs — the classes the Features demos use, against their styles.
//
// The demos are written with the app's class names and drawn by public/app-ui.css, a copy of the
// release's styles. When a release drops a class, the new copy leaves the demos that use it
// unstyled, and nothing else fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { blocks } from "../tools/app-ui.mjs";

const read = (p) => readFile(new URL(`../public/${p}`, import.meta.url), "utf8");

/** Classes that no rule styles, with the demos they are in: the app writes them for its own code, or
 *  the look comes from another class on the same element. */
const NO_STYLE = {
  "build-bar": "concierge rooms build-deploy-shipped",
  "discuss-views": "concierge rooms build-deploy-shipped",
  mine: "concierge read-aloud rail images reply library-pills steer interrupt attachments drag",
  busy: "concierge agents",
  ok: "concierge agents",
  "mark-gray": "concierge agents",
  "lane-backlog": "board",
  "col-backlog": "board",
  "col-blocked": "board",
  "col-in_progress": "board pills",
  "col-done": "board",
  "lane-done": "board",
  "voice-thread": "voice",
  "vc-caption": "voice",
  "vc-draft": "voice",
  "emoji-button": "voice paste-pills screenshot",
  quiet: "attention",
  blocked: "agents",
  n: "agents",
  "frame-deploy": "deploy",
  decision: "memory-sidebar",
  "frame-shares": "shares",
  tick: "rail",
  "thread-last": "reply",
  "needs-person": "voices",
  size: "pills",
  "task-reference": "pills inbox-card",
  hands: "inbox-card",
  "inbox-card-body": "inbox-card",
  "agent-name": "latest-pictures",
  muted: "inbox-card",
  "pr-state": "inbox-card",
  "command-close": "chat-search",
  primary: "library",
  "lib-remove": "library library-labels library-undo library-open",
  "lib-undo": "library-undo",
  "frame-thread": "library-pills steer interrupt attachments",
  "frame-paste": "paste-pills screenshot",
  "above-slot": "paste-pills",
  "paste-slot": "paste-pills",
  steered: "steer",
  "limit-back": "limits",
  "assignee-label": "assignee",
  accounts: "usage",
  "card-discussion": "board",
  reply: "board",
  "autonomy-instructions": "autonomy",
  "autonomy-instructions-default": "autonomy",
  "frame-local": "local",
};

/** The classes public/features.js adds to a demo while it runs: an opened card, a voice chat. */
const ADDED = {
  board: "drawer-head close task-section card-discussion discussion-list discussion-line reply card-comment who text muted task-panel-content task-top task-scroll task-meta task-chat",
  voice: "on talk-key vc-interim msg me bubble who",
};

const SITE = new Set(["app-ui.css", "features-demo.css", "deploy-demo.css"]);
const classNames = (selector) => [...selector.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((m) => m[1]);
/** The selector without each `:name(…)` that `opening` matches, whatever is nested in it. */
function without(selector, opening) {
  for (let m; (m = opening.exec(selector)); ) {
    let end = m.index + m[0].length;
    for (let depth = 1; depth && end < selector.length; end++) depth += { "(": 1, ")": -1 }[selector[end]] ?? 0;
    selector = selector.slice(0, m.index) + selector.slice(end);
  }
  return selector;
}
/** Split on the commas between selectors, not those inside :is() and the like. */
function splitList(list) {
  const out = [""];
  let depth = 0;
  for (const c of list) {
    depth += { "(": 1, ")": -1 }[c] ?? 0;
    if (c === "," && !depth) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
}
/** Each selector of a stylesheet, as the classes it names and those an element's place must have. */
function selectors(css) {
  return blocks(css).flatMap(({ prelude, body }) => {
    if (prelude.startsWith("@keyframes")) return [];
    if (prelude.startsWith("@")) return selectors(body);
    return splitList(prelude.replace(/\[[^\]]*\]/g, "")).map((one) => {
      const applies = without(one, /:not\(/);
      return { names: classNames(applies), needs: classNames(without(applies, /:[\w-]+\(/)) };
    });
  });
}
/** The classes in `markup` that no selector could apply to there: one that also needs a class the demo
 *  doesn't have styles some other place. */
function unstyled(markup, sheet) {
  const used = new Set([...markup.matchAll(/\sclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));
  const styled = new Set(sheet.filter((s) => s.needs.every((c) => used.has(c))).flatMap((s) => s.names));
  return [...used].filter((c) => !styled.has(c));
}

test("features: every demo's classes are styled by its stylesheets, or known to have no style", async () => {
  const html = await read("features.html");
  const templates = [...html.matchAll(/<template shadowrootmode="open">([\s\S]*?)<\/template>/g)];
  assert.ok(templates.length > 30, "the page's demos weren't found: update this test");
  assert.equal(templates.length, html.split("<template").length - 1, "a demo's template is written another way: update this test");
  const sheets = Object.fromEntries(await Promise.all([...SITE].map(async (f) => [f, selectors(await read(f))])));
  const wrong = [];
  const seen = new Set();
  for (const { 1: markup, index } of templates) {
    const demo = [...html.slice(0, index).matchAll(/<(?:article|section)\b[^>]*\sid="([^"]+)"/g)].pop()?.[1];
    assert.ok(demo, "a demo has no article or section with an id around it");
    const files = [...markup.matchAll(/<link rel="stylesheet" href="\/([^"]+)">/g)].map((m) => m[1]);
    assert.ok(files.length && files.every((f) => SITE.has(f)), `${demo}: unexpected stylesheets ${files}`);
    const all = `${markup}<i class="${ADDED[demo] ?? ""}"></i>`;
    for (const c of unstyled(all, files.flatMap((f) => sheets[f]))) {
      seen.add(`${demo} ${c}`);
      if (!NO_STYLE[c]?.split(" ").includes(demo)) wrong.push(`the "${demo}" demo uses .${c}, which ${files.join(", ")} don't style there. Redraw it with the release's markup; add it to NO_STYLE only if the app has no style for it either`);
    }
  }
  // An entry left behind would hide the class losing its style later.
  for (const [c, demos] of Object.entries(NO_STYLE)) {
    for (const demo of demos.split(" ")) if (!seen.has(`${demo} ${c}`)) wrong.push(`the "${demo}" demo's .${c} has a style now, or is gone: take it off NO_STYLE`);
  }
  assert.ok(!wrong.length, `\n- ${wrong.join("\n- ")}`);
});

test("features.js: every class it adds to a demo is listed, so its style is checked too", async () => {
  const js = await read("features.js");
  const found = [...js.matchAll(/\bel\("\w+", [^",()]*"([^"]+)"|\bclassName(?: =|:) "([^"]+)"|\bclassList\.(?:add|toggle)\("([^"]+)"/g)];
  // A Discussion message's kind, its fourth value, becomes a class on its line.
  const kinds = [...js.matchAll(/^\s*\["[^"]*", "\d+:\d+", "[^"]*", "([^"]+)"\],?$/gm)].map((m) => m[1]);
  assert.equal(kinds.length, js.match(/^\s*\["[^"]*", "\d+:\d+", .*", "[\w -]+"\],?$/gm)?.length, "a message is written another way: update this test");
  const adds = new Set([...kinds, ...found.map((m) => m[1] ?? m[2] ?? m[3])].flatMap((names) => names.split(" ")));
  assert.ok(adds.has("discussion-line") && adds.has("bubble") && adds.has("on") && adds.has("reply"), "features.js adds classes another way: update this test");
  const listed = new Set(Object.values(ADDED).flatMap((names) => names.split(" ")));
  assert.deepEqual([...adds].filter((c) => !listed.has(c)), [], "add these to ADDED, under the demo they are used in");
  assert.deepEqual([...listed].filter((c) => !adds.has(c)), [], "features.js no longer adds these: take them off ADDED");
});

test("a class counts as styled only where a rule could apply", () => {
  const markup = '<div class="room share"><p class="row on">Hi</p></div>';
  const left = (css) => unstyled(markup, selectors(css));
  assert.deepEqual(left(".room .share, .row.on { color: red }"), []);
  assert.deepEqual(left(".room.share { color: red } @media (max-width: 720px) { .row { color: red } }"), ["on"]);
  assert.deepEqual(left(".room.share, .rows, .drawer .row, .on-top { color: red }"), ["row", "on"], "another class, or another place");
  assert.deepEqual(left(".room.share:not(.row, :is(.on)) { color: red }"), ["row", "on"], "a rule that leaves it out");
  assert.deepEqual(left('.room.share :is(.row, .line):not(.off)[title=".on"] { color: red }'), ["on"]);
});
