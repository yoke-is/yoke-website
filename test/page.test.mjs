// Run: node --test test/*.test.mjs  — the attribute contract between index.html and waitlist.js for the download switch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const js = await readFile(new URL("../public/waitlist.js", import.meta.url), "utf8");

test("download switch: index.html carries the hooks waitlist.js uses", () => {
  assert.match(html, /id="download"[^>]*\n?\s*data-download-url="/);
  assert.match(js, /getElementById\("download"\)\?\.dataset\.downloadUrl/);
  assert.ok((html.match(/data-download-link/g) || []).length >= 2, "nav and hero CTAs");
  assert.match(js, /\[data-download-link\]/);
  const download = html.slice(html.indexOf('id="download"'), html.indexOf("</section>", html.indexOf('id="download"')));
  assert.doesNotMatch(download, /<h2|<form|type="email"/, "the section is just the download button and its note");
});

test("download: every Get Yoke for Mac control links to the latest signed DMG, with an Apple mark", () => {
  const dmg = "https://github.com/yoke-is/yoke/releases/latest/download/Yoke.dmg";
  assert.ok(html.includes(`data-download-url="${dmg}"`));
  const ctas = [...html.matchAll(/<a [^>]*data-download-link[^>]*>[\s\S]*?Get Yoke for Mac<\/a>/g)].map((m) => m[0]);
  assert.equal(ctas.length, 3, "nav, hero, download section");
  for (const a of ctas) assert.ok(a.includes(`href="${dmg}"`), a);
  assert.doesNotMatch(html, /macOS 13\+ on Apple silicon/);
});

test("analytics: index.html loads analytics.js; HTML is no-transform so Cloudflare can't inject a beacon", async () => {
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(html, /<script src="\/analytics.js" defer><\/script>/);
  assert.match(headers, /^\/\n  Cache-Control: [^\n]*no-transform/m);
  assert.match(headers, /^\/index\.html\n  Cache-Control: [^\n]*no-transform/m);
  const csp = headers.match(/Content-Security-Policy: (.*)/)?.[1];
  assert.equal(csp, "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
    "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
});

test("sign-up is observable: /signup loads analytics.js unaltered, and the Worker keeps its error lines", async () => {
  const signup = await readFile(new URL("../public/signup.html", import.meta.url), "utf8");
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  const wrangler = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(signup, /<script src="\/analytics.js" defer><\/script>/);
  assert.match(headers, /^\/signup\n  Cache-Control: [^\n]*no-transform/m);
  // Console lines only ("sign-up failed" and the like): invocation logs would keep each request's
  // metadata, which the Worker otherwise reduces to a salted hash.
  const section = (name) => wrangler.split(/^\[/m).find((part) => part.startsWith(`${name}]`)) ?? "";
  assert.match(section("observability"), /^enabled = true\b/m);
  assert.match(section("observability.logs"), /^enabled = true\b/m);
  assert.match(section("observability.logs"), /^invocation_logs = false\b/m);
  // PostHog never records the email field itself, only that the form was used.
  assert.match(signup, /<input id="signup-email" class="ph-no-capture"/);
});

test("agents roster shows the supported tools with product marks", () => {
  const roster = html.slice(html.indexOf('<ul class="roster"'), html.indexOf("</ul>", html.indexOf('<ul class="roster"')));
  for (const label of ["Claude", "Codex", "Gemini", "Grok", "Hermes Agent"]) assert.ok(roster.includes(label), label);
  assert.equal((roster.match(/<svg /g) || []).length, 4);
  assert.doesNotMatch(roster, />Cl<|>Cx<|class="soon"/);
});

test("built in the open: a carousel right after the agents band, swarm runtime first, Tauri and Rust last, no auto-advance", async () => {
  const order = [...html.matchAll(/<section [^>]*aria-labelledby="(\w+)-title"/g)].map((m) => m[1]);
  assert.deepEqual(order.slice(0, 3), ["hero", "agents", "built"]);
  const track = html.slice(html.indexOf('<ul class="track"'), html.indexOf("</ul>", html.indexOf('<ul class="track"')));
  assert.match(track, /<ul class="track"[^>]*tabindex="0"/);
  const names = [...track.matchAll(/<li class="slide"><h3>(?:<a [^>]*>)?([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(names.slice(0, 2), ["Swarm runtime", "Beads"]);
  assert.match(track, /The open-source engine that runs teams of coding agents and passes work between them\./);
  assert.match(html, /<button [^>]*data-dir="-1"[^>]*>[\s\S]*?<\/button>\s*<ul class="track"/, "previous sits left of the row");
  assert.match(html, /<\/ul>\s*<button [^>]*data-dir="1"/, "next sits right of the row");
  assert.deepEqual(names.slice(-2), ["Tauri", "Rust"]);
  assert.ok(names.includes("Knightwatch"), "Knightwatch is in the row");
  assert.match(track, /<a href="https:\/\/github\.com\/plow-pbc\/knightwatch-reviewer">Knightwatch<\/a><\/h3><p>An AI code reviewer that traces causality across files\.<\/p>/);
  assert.equal(names.length, 8);
  const js = await readFile(new URL("../public/carousel.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /setInterval|setTimeout/);
  assert.match(js, /prefers-reduced-motion/);
  assert.doesNotMatch(js, /\.disabled\s*=/, "a disabled button drops keyboard focus; use aria-disabled");
  assert.match(js, /setAttribute\("aria-disabled"/);
  assert.match(js, /getAttribute\("aria-disabled"\) === "true"\) return/);
  assert.match(js, /new ResizeObserver\(update\)\.observe\(track\)/);
  assert.doesNotMatch(js, /addEventListener\("resize"/);
  assert.equal((html.match(/aria-labelledby="built-title"/g) || []).length, 1, "the section heading labels the carousel once");
  const sectionMatch = html.match(/<section [^>]*aria-labelledby="built-title"[^>]*>/);
  assert.ok(sectionMatch, "built-title section exists");
  const section = sectionMatch[0];
  assert.match(section, /aria-roledescription="carousel"/);
  const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.carousel \.track \{ grid-column: 2; \}/, "the track keeps the middle column when the buttons are hidden");
  assert.match(css, /\.carousel-btn\[data-dir="-1"\] \{ grid-column: 1; \}/);
  assert.match(css, /\.carousel-btn\[data-dir="1"\] \{ grid-column: 3; \}/);
  assert.match(css, /\.carousel-btn\[hidden\] \{ display: block; visibility: hidden; \}/, "hidden buttons keep their columns, so the track never changes width");
  assert.match(js, /if \(hide && \[prev, next\]\.includes\(document\.activeElement\)\)\s*\{?\s*track\.focus\(\{\s*preventScroll:\s*true\s*\}\)[\s\S]*?prev\.hidden = next\.hidden = hide/, "focus moves to the track before the buttons hide");
});

test("copy: current wording", () => {
  assert.match(html, /<h1 id="hero-title">The <span class="accent">multi<\/span>player<br>software factory<\/h1>\s*<p class="product-line">Invite anyone\. Swarm <span class="accent">together<\/span>\.<\/p>\s*<div class="actions">/, "one bold line under the headline, its last word amber");
  assert.doesNotMatch(html, /class="tagline"/, "the hero says it; no separate tagline");
  const hero = html.slice(html.indexOf('<div class="hero-copy">'), html.indexOf('<div class="hero-demo"'));
  assert.doesNotMatch(hero, /class="lede"|You and your team|Built for teams/, "the old two lines are gone from the hero");
  assert.match(html, /<p class="big">Three agents is comfortable\. Six is a part-time job\. So Yoke asks a person last: four steps stand between your swarm and your Slack\.<\/p>/);
  assert.match(html, /Fork on GitHub<\/a>/);
  assert.match(html, /<h2 id="built-title">Built in the <span class="accent">open<\/span><\/h2>/);
  assert.match(html, /<h2 id="promises-title">Design <span class="accent">principles<\/span><\/h2>/);
  assert.match(html, /<h2 id="problem-title">Agents multiply\. <span class="accent">Attention<\/span> doesn’t\.<\/h2>/);
  assert.match(html, /<h2 id="tabs-title">Tabs were for <span class="accent">browsers<\/span><\/h2>\s*<div class="body">\s*<p class="big">Stop being the human router for terminal output\./);
  assert.match(html, /<h2 id="agents-title">Add any <span class="accent">agent<\/span>\.<br>The swarm manages&nbsp;them<\/h2>/);
  const stepsAt = html.indexOf('<ol class="steps">');
  assert.ok(stepsAt >= 0, "the ladder's steps");
  const steps = html.slice(stepsAt, html.indexOf("</ol>", stepsAt));
  assert.deepEqual([...steps.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]), ["Memory first", "Another agent second", "A reversible default third", "You, last"]);
  assert.match(html, /Questions arrive in chat/);
  assert.match(html, /<h2 id="memory-title">Memory powered by <a class="accent" href="https:\/\/sparkle\.ai">Sparkle<\/a><\/h2>/);
  assert.match(html, /The first software factory with a memory for decisions: your team’s decisions become standing answers the whole swarm uses\./);
  assert.doesNotMatch(html, /One card\. One key/);
  assert.match(html, /Your swarm, your machines, your files\./);
  // A hosted option and remote machines are coming: no promises against either.
  for (const promise of [/no hosted service/i, /never leaves/i, /runs on your Mac/i, /nobody else|only Yoke|no one else/i]) assert.doesNotMatch(html, promise);
  const headings = [...html.matchAll(/<(h[12])\b[^>]*\bid="([\w-]+)"[^>]*>([\s\S]*?)<\/\1>/g)];
  assert.equal(headings.length, 9);
  // "Agents multiply. Attention doesn't." is two full sentences, so it keeps its period; other headings don't.
  for (const [, , id, inner] of headings.filter(([, , id]) => id !== "problem-title")) assert.doesNotMatch(inner.replace(/<[^>]+>/g, "").trim(), /\.$/, `${id} has no trailing period`);
  assert.match(html, /<li class="roster-any">and anything that runs in a terminal<\/li>/);
  assert.match(html, /<footer[\s\S]*<p><a href="\/signup">Sign up for updates<\/a> · <a href="\/changelog">Changelog<\/a> · <a href="\/docs\/privacy">Privacy<\/a> · <a href="\/terms">Terms<\/a> · Crafted with ❤️ by <a href="\/contributors">these contributors<\/a> · <a class="footer-x" href="https:\/\/x\.com\/yoke_software" aria-label="Yoke on X \(@yoke_software\)">[\s\S]*?<\/a><\/p>\s*<\/footer>/);
  assert.doesNotMatch(html, /Open source under the MIT License/);
  assert.match(html, /<title>Yoke: the multiplayer software factory<\/title>/);
  assert.doesNotMatch(html, /harness/i);
  for (const id of ["hero", "agents", "problem", "memory", "promises", "tabs", "oss", "built", "together"]) {
    const h = html.match(new RegExp(`id="${id}-title">(.*?)</h[12]>`))[1];
    assert.equal((h.match(/class="accent"/g) || []).length, 1, id);
  }
});

test("design principles: six, without the two the ladder already says; no trailing periods on their headings", () => {
  const list = html.slice(html.indexOf('<ul class="promises body">'), html.indexOf("</ul>", html.indexOf('<ul class="promises body">')));
  const heads = [...list.matchAll(/<li><h3>([^<]+)<\/h3><p>[^<]+<\/p><\/li>/g)].map((m) => m[1]);
  assert.deepEqual(heads, ["Protect human attention first", "Ask only what only a person can decide",
    "Ask the owner, not whoever started it", "Evidence, not claims",
    "People grant autonomy, agents never take it", "The team owns the record"]);
  const lines = [...list.matchAll(/<\/h3><p>([^<]+)<\/p>/g)].map((m) => m[1]);
  assert.deepEqual(lines, ["Every feature must mean fewer interruptions.",
    "Irreversible steps, big spends, taste and legal calls.", "Questions go to whoever owns the area, within their budget.",
    "Done means proof, reviewed by another vendor where possible.",
    "Everything done for you is logged and undoable.", "Plain files on your machine. Nothing locked in."]);
});

test("teams collaborate shows a shared canvas between Memory and principles", () => {
  const order = [...html.matchAll(/<section [^>]*aria-labelledby="(\w+)-title"/g)].map((m) => m[1]);
  assert.equal(order.indexOf("together"), order.indexOf("memory") + 1);
  assert.equal(order.indexOf("promises"), order.indexOf("together") + 1);
  assert.match(html, /class="shared-canvas"/);
  assert.match(html, /Shared live with the room/);
  assert.match(html, /Priya Raman/);
  assert.match(html, /Lena Ortiz/);
});

test("accent words are bright amber text colour only, everywhere (head chef accepts the contrast on white)", async () => {
  const css = (await readFile(new URL("../public/styles.css", import.meta.url), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]*\.accent\b[^{}]*)\{([^}]*)\}/g)];
  assert.equal(rules.length, 1);
  assert.equal(rules[0][1].trim(), ".accent");
  assert.match(rules[0][2], /^\s*color:\s*var\(--amber\);\s*$/);
  assert.match(css, /--amber:\s*#FFB200;/);
});

test("copy: Yoke is the multiplayer software factory everywhere; 'harness' only names the memory that keeps decisions", async () => {
  const root = new URL("../", import.meta.url);
  // Every page and every source of user-facing text; tests are left out, since they name the word.
  const files = [];
  for (const dir of ["public", "src", "tools"]) {
    for (const f of await readdir(new URL(dir, root), { recursive: true })) {
      const parts = f.split(/[\\/]/);
      if (/\.(html|js|mjs|css)$/.test(f) && !parts.some((p) => p === "vendor" || p === "node_modules")) files.push(`${dir}/${parts.join("/")}`);
    }
  }
  files.push("README.md");
  for (const f of ["public/support/index.html", "public/docs/voice.html", "src/digest.js", "tools/og.html", "tools/app-ui.mjs"]) assert.ok(files.includes(f), `walks to ${f}`);
  const uses = [];
  for (const f of files) for (const m of (await readFile(new URL(f, root), "utf8")).matchAll(/^.*harness.*$/gim)) uses.push([f, m[0].trim().slice(0, 160)]);
  assert.equal(uses.length, 1, `only the team-memory card may say harness: ${JSON.stringify(uses)}`);
  assert.equal(uses[0][0], "public/features.html");
  assert.match(uses[0][1], /memory is the harness that keeps decisions/i);
  for (const tag of [
    /<title>Yoke: the multiplayer software factory<\/title>/,
    /<meta name="description" content="Yoke is the open-source multiplayer software factory\./,
    /<meta property="og:title" content="Yoke: the multiplayer software factory">/,
    /<meta property="og:description" content="Yoke is the open-source multiplayer software factory\./,
    /<meta name="twitter:title" content="Yoke: the multiplayer software factory">/,
    /<meta name="twitter:description" content="Yoke is the open-source multiplayer software factory\./,
  ]) assert.match(html, tag, `the page's ${tag.source.slice(1, 25)}… says multiplayer software factory`);
});

test("social descriptions use the team positioning", () => {
  for (const tag of ["name=\"description\"", "property=\"og:description\"", "name=\"twitter:description\""]) {
    assert.ok(html.includes(`${tag} content="Yoke is the open-source multiplayer software factory. Built for teams of 2–100 people and 2–100 agents to swarm together effectively."`), `${tag} carries the team positioning`);
  }
});

test("Memory describes Sparkle and links its name on home and Features", async () => {
  const features = await readFile(new URL("../public/features.html", import.meta.url), "utf8");
  for (const [page, id] of [[html, "memory-title"], [features, "f-sparkle"]]) {
    assert.ok(page.includes(`<h2 id="${id}">Memory powered by <a class="accent" href="https://sparkle.ai">Sparkle</a></h2>`));
    assert.ok(page.includes("Sparkle is a real-time moments API classifier that pulls meaning out of everything your agents and your team do."));
  }
  assert.doesNotMatch(html, /Next: a Memory view/);
  const order = [...html.matchAll(/<section [^>]*aria-labelledby="(\w+)-title"/g)].map((m) => m[1]);
  assert.equal(order.indexOf("memory"), order.indexOf("problem") + 1);
  const docs = await readFile(new URL("../public/docs.html", import.meta.url), "utf8");
  assert.ok(docs.includes('<h2 id="sparkle">Memory powered by <a href="https://sparkle.ai">Sparkle</a></h2>'));
  assert.ok(docs.includes("Sparkle is a real-time moments API classifier"));
  assert.doesNotMatch(docs, /First up: a Memory view/);
  for (const [name, page] of [["home", html], ["features", features], ["docs", docs]]) {
    for (const [, , inner] of page.matchAll(/<(p|li|h[1-6]|figcaption|dd)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const text = inner.replace(/<[^>]+>/g, "");
      if (/Sparkle/.test(text)) assert.doesNotMatch(text, /open[\s-]+source/i, `${name}: ${text}`);
    }
  }
});

test("home: no Coming soon tags", () => {
  assert.doesNotMatch(html, /class="soon"|Coming soon/i);
});

test("home: an empty hero slot for the app demo, spanning the hero under its copy", () => {
  const hero = html.match(/<section class="hero wrap grid"[\s\S]*?<\/section>/)[0];
  assert.match(hero, /<\/div>\s*<div class="hero-demo" id="app-demo"><\/div>\s*<\/section>$/);
});

test("footer: every page's footer links to Yoke on X with an icon and an accessible name", async () => {
  const root = new URL("../", import.meta.url);
  const pages = (await readdir(new URL("public/", root), { recursive: true }))
    .filter((f) => f.endsWith(".html") && !f.startsWith("vendor")).map((f) => `public/${f}`);
  const sources = [...pages, "src/changelog.js", "tools/blog.mjs"];
  let footers = 0;
  for (const file of sources) {
    const text = await readFile(new URL(file, root), "utf8");
    const footer = text.match(/<footer class="site-footer[\s\S]*?<\/footer>/)?.[0];
    if (!footer) continue;
    footers++;
    assert.match(footer, / · Crafted with ❤️ by <a href="\/contributors">these contributors<\/a> · /, file);
    assert.doesNotMatch(footer, /Created by/, file);
    assert.match(footer, /<a class="footer-x" href="https:\/\/x\.com\/yoke_software" aria-label="Yoke on X \(@yoke_software\)"><svg [^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg><\/a>/, file);
  }
  assert.ok(footers >= sources.length - 2, `${footers} of ${sources.length} files have a footer`);
});

test("contributors: the page the credit line opens exists", async () => {
  const html = await readFile(new URL("../public/contributors.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="canonical" href="https:\/\/yoke\.is\/contributors">/);
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(headers, /^\/contributors\n  Cache-Control: [^\n]*no-transform$/m);
  assert.match(html, /<h1>The people who <span class="accent">craft Yoke<\/span><\/h1>/);
  assert.match(html, /<a href="https:\/\/github\.com\/yoke-is\/yoke\/graphs\/contributors">/);
});
