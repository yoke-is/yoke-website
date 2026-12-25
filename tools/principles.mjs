// The design principles that have their own page, and which features serve each of them. This file is
// the one place for both. `node tools/principles.mjs` writes public/principles/<slug>.html and the
// pills under each feature on /features; run `node tools/llms.mjs` after it and commit the output.
// test/principles.test.mjs fails when the committed files differ from a fresh build.
//
// To give another principle a page: add it to PRINCIPLES, name it in the `serves` of the features that
// serve it, and link its heading on the home page.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { SITE_NAV } from "../src/site-nav.js";
import { find, parse, plain } from "./llms.mjs";

const SITE = "https://yoke.is";
const ROOT = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(`public/${path}`, ROOT), "utf8");

// `name` is the heading everywhere; `accent` is its one amber word. `lead` and `body` are HTML.
export const PRINCIPLES = [
  {
    slug: "humans-and-agents",
    name: "Humans and agents, each at their best",
    accent: "best",
    description: "People bring ideas and taste; agents never tire. Yoke gives them the same channels and threads, so each can build on the other.",
    lead: "People are at their best coming up with ideas together. Agents are at their best getting a lot done without a rest. Yoke is where the two dance together.",
    body: [
      ["What people do best", "Inspiration, collaboration, creativity, and being a thought partner to someone else. People notice what’s missing, and they care how a thing feels to use."],
      ["What agents do best", "Output. They work on many things at once, keep going through the night, and don’t mind being asked for a tenth version."],
      ["Where they meet", "In the same channels and threads, much like Slack. You post half an idea. An agent comes back with a draft. A teammate draws on it, and two more agents take it further. Everyone builds on what the others see and make."],
    ],
  },
  {
    slug: "protect-human-attention",
    name: "Protect human attention",
    accent: "attention",
    description: "Agents can swarm. Human attention can’t. How Yoke keeps the questions that reach you few, and easy to answer.",
    lead: "Agents can swarm. Human attention can’t.",
    body: [
      ["You have room for about four things", "That’s how many a person can hold in mind at once, by <a href=\"https://doi.org/10.1017/S0140525X01003922\">psychologist Nelson Cowan’s 2001 estimate</a>. An older one, <a href=\"https://doi.org/10.1037/h0043158\">George Miller’s from 1956</a>, was more generous: seven, give or take two. Some agents can hold a million tokens, which is several novels. So if five of them ask you something at once, it’s fine to have forgotten the first question."],
      ["How Yoke protects it", "It asks a person last. An agent first looks for an answer the team already gave, then asks another agent, then takes a step that can be undone. What still needs you waits in one Inbox, and each item says what it needs and why. You choose how much agents do before they ask."],
    ],
  },
];

// Each feature by its id on /features, in that page's order, with what it does for each principle.
// Its name is the heading the page gives it.
export const FEATURES = [
  { id: "concierge", serves: {
    "humans-and-agents": "Say what you want once, and a team of agents gets to work on it.",
    "protect-human-attention": "You talk to one Concierge. It hands out the work and reports back." } },
  { id: "board", serves: {
    "humans-and-agents": "People and agents share channels, beside a board the agents keep up to date." } },
  { id: "voice", serves: {
    "humans-and-agents": "Think out loud, and your agents hear it." } },
  { id: "attention", serves: {
    "protect-human-attention": "A banner when a person or an answer needs you. The rest waits in one Inbox." } },
  { id: "rooms", serves: {
    "humans-and-agents": "Bring in the people whose ideas and taste you want." } },
  { id: "canvas", serves: {
    "humans-and-agents": "People draw the idea together, then hand it to agents to build." } },
  { id: "agents", serves: {
    "humans-and-agents": "With automatic staffing on, agents join when tasks are ready.",
    "protect-human-attention": "Look for red. That’s where you’re needed." } },
  { id: "images", serves: {
    "humans-and-agents": "Paste a picture, and people and agents both see it." } },
  { id: "reactions", serves: {
    "humans-and-agents": "Draw on a picture, and the agent sees what you mean." } },
  { id: "reply", serves: {
    "humans-and-agents": "People and agents build on each other’s answers in one thread." } },
  { id: "pills", serves: {
    "protect-human-attention": "See a task’s status, priority and size without opening it." } },
  { id: "steer", serves: {
    "humans-and-agents": "Add a thought while an agent works, without stopping it." } },
  { id: "limits", serves: {
    "humans-and-agents": "Agents paused on a plan limit move to an account with room and carry on.",
    "protect-human-attention": "Yoke moves paused agents to an account with room, so you don’t have to watch each plan." } },
  { id: "autonomy", serves: {
    "protect-human-attention": "Choose how much agents do before they ask you." } },
];

const fail = (msg) => { throw new Error(`tools/principles.mjs: ${msg}`); };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export const pathOf = (p) => `/principles/${p.slug}`;
const bySlug = (slug) => PRINCIPLES.find((p) => p.slug === slug) ?? fail(`no principle "${slug}"`);

const pills = (feature) => `<p class="serves"><span class="visually-hidden">Design principles: </span>${
  PRINCIPLES.filter((p) => p.slug in feature.serves).map((p) => `<a href="${pathOf(p)}">${esc(p.name)}</a>`).join(" ")}</p>`;

/** /features with each feature's pills under its text, replacing those already there. */
export function withPills(html, features = FEATURES) {
  let out = html.replace(/\n *<p class="serves">.*<\/p>(?=\n)/g, "");
  for (const f of features) {
    Object.keys(f.serves).forEach(bySlug);
    const at = out.search(new RegExp(`<(section|article) [^>]*id="${f.id}"`));
    if (at < 0) fail(`/features has no "${f.id}"`);
    // Its text is the first paragraph on a line of its own, before its demo.
    const text = /\n( *)<p>.*<\/p>(?=\n)/.exec(out.slice(at));
    if (!text || out.slice(at, at + text.index).includes("demo-host")) fail(`"${f.id}" has no text before its demo`);
    const end = at + text.index + text[0].length;
    out = `${out.slice(0, end)}\n${text[1]}${pills(f)}${out.slice(end)}`;
  }
  return out;
}

export function featureName(id, tree = parse(read("features.html"))) {
  const heading = find(tree, (n) => n.attrs.id === `f-${id}`) ?? fail(`/features has no heading for "${id}"`);
  return plain(heading).replace(/\s+/g, " ").trim();
}

function page(p) {
  const tree = parse(read("features.html"));
  const title = esc(p.name).replace(p.accent, `<span class="accent">${p.accent}</span>`);
  const others = PRINCIPLES.filter((o) => o !== p);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(p.name)} · Yoke</title>
  <meta name="description" content="${esc(p.description)}">
  <link rel="canonical" href="${SITE}${pathOf(p)}">
  <meta name="theme-color" content="#FFFFFF">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Yoke">
  <meta property="og:url" content="${SITE}${pathOf(p)}">
  <meta property="og:title" content="${esc(p.name)} · Yoke">
  <meta property="og:description" content="${esc(p.description)}">
  <meta property="og:image" content="${SITE}/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/styles.css">
  <script src="/account-nav.js" defer></script>
  <script src="/analytics.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>

  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
    ${SITE_NAV}
  </header>

  <main id="main">
    <section class="band wrap grid">
      <h1>${title}</h1>
      <div class="body principle">
        <p class="big">${p.lead}</p>
${p.body.map(([h, text]) => `        <h2>${h}</h2>\n        <p>${text}</p>`).join("\n")}
      </div>
    </section>

    <section class="band wrap grid" aria-labelledby="features-title">
      <h2 id="features-title">Features that <span class="accent">serve</span> it</h2>
      <ul class="promises body">
${FEATURES.filter((f) => p.slug in f.serves).map((f) => `        <li><h3><a href="/features#${f.id}">${esc(featureName(f.id, tree))}</a></h3><p>${esc(f.serves[p.slug])}</p></li>`).join("\n")}
      </ul>
    </section>

    <section class="band band-compact wrap grid" aria-label="More">
      <div class="body">
        <p>${[...others.map((o) => `<a class="quiet-link" href="${pathOf(o)}">${esc(o.name)}</a>`), `<a class="quiet-link" href="/#principles">All design principles</a>`].join(" · ")}</p>
      </div>
    </section>
  </main>

  ${read("features.html").match(/<footer class="site-footer wrap">[\s\S]*?<\/footer>/)[0]}
</body>
</html>
`;
}

export function build() {
  const out = { "features.html": withPills(read("features.html")) };
  for (const p of PRINCIPLES) out[`${pathOf(p).slice(1)}.html`] = page(p);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(new URL("public/principles/", ROOT), { recursive: true });
  for (const [path, text] of Object.entries(build())) {
    writeFileSync(new URL(`public/${path}`, ROOT), text);
    console.log(`public/${path} (${text.length} bytes)`);
  }
}
