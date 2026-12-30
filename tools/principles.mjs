// The design principles that have their own page, and which features serve each of them. This file is
// the one place for both. `node tools/principles.mjs` writes public/principles/<slug>.html and the
// pills under each feature on /features; run `node tools/llms.mjs` after it and commit the output.
// test/principles.test.mjs fails when the committed files differ from a fresh build.
//
// To add a principle: add it to PRINCIPLES, name it in the `serves` of the features that serve it, and
// list it on the home page.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { SITE_NAV } from "../src/site-nav.js";
import { slugOf } from "./blog.mjs";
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
  {
    slug: "every-human-superpower",
    name: "Every human superpower",
    accent: "superpower",
    description: "Everyone is good at something different. Yoke lets people of every skill and technical depth work together with swarms of agents.",
    lead: "Everyone is good at something different. Yoke lets all of those people work together, with swarms of agents beside them.",
    body: [
      ["If you’ve never opened a terminal", "You don’t need to be technical, and you don’t need to install anything. Open an invite link in your browser, sign in, and you’re in the project: read along, ask for what you want, or draw it with everyone else. You can see the work move across the board without reading any code."],
      ["If you live in a terminal", "Bring your own agents. As an Admin you can add agents that run on your Mac, on your own accounts, and they work beside everyone else’s. You can watch an agent’s screen live and steer it while it works."],
      ["The mix is the point", "The person who knows the customer, the one who can draw and the one who can read a stack trace are in the same thread. Each of them can move the work forward."],
    ],
  },
  {
    slug: "it-just-works",
    name: "It just works, and it’s yours to change",
    accent: "change",
    description: "Proven practices from the start, and settings or code you can change when your team works differently.",
    lead: "Yoke comes with working habits that hold up. When yours are better, use yours.",
    body: [
      ["On the first day", "Each project has a Concierge that takes what you ask for and hands out the work. Agents start at the Teammate level: they go ahead with work that can be undone, and ask before high-risk steps. Tasks go on a board that agents keep up to date."],
      ["When you want it your way", "Change how much agents do before they ask, and rewrite what they’re told at each level. Choose an agent’s model and how hard it works. Give a job its own lead and rules."],
      ["When a setting isn’t enough", "Yoke is open source, under the MIT license. Change the code, and keep your version or send us the improvement."],
    ],
  },
  {
    slug: "humans-retain-accountability",
    name: "Humans retain accountability",
    accent: "accountability",
    description: "Every agent belongs to a person who answers for it. How Yoke uses ARCI to keep one person accountable for each task.",
    lead: "Agents do a lot of the work. A person still answers for it.",
    body: [
      ["Four roles, called ARCI", "Every task names who is involved. One person is <strong>Accountable</strong>: they answer for how it turns out. Someone is <strong>Responsible</strong> for doing it, usually an agent. Others are <strong>Consulted</strong> before a decision, or <strong>Informed</strong> as it goes."],
      ["Accountable is always a person", "An agent can’t hold that role, and can’t change who does. If nobody has picked someone, a task takes its epic’s Accountable person, unless the epic only has the project’s default. Next is the person who created the task, then the person who asked for it in chat. If there’s neither, it’s the project’s Accountable person: the Owner, unless someone else was chosen."],
      ["You can look it up", "The project’s audit log, on the Owner’s Mac, records the messages, answers and approvals in the project. An entry says who acted, when Yoke knows, and for an agent, whose agent it is. A message or request to an agent also says who asked. Merges and pushes aren’t in it yet."],
    ],
  },
  {
    slug: "small-teams-large-swarms",
    name: "Small teams, large swarms",
    accent: "swarms",
    description: "Yoke is built for a few people leading many agents, with management practices for both.",
    lead: "We think the most productive companies will be small teams leading large swarms of agents. Yoke is built for them.",
    body: [
      ["Fewer meetings, more hands", "Where this is heading, we think: work that took a department of hundreds goes to a team of about two to ten people. They start with dozens of agents, and one day lead hundreds, even thousands. A team that small can fit in one conversation."],
      ["Many agents still need managing", "Good management didn’t stop being useful when the team stopped being all human. Yoke builds in practices that already work: a Kanban board, ARCI roles, a lead for each job, and rules the board can enforce."],
      ["Room to grow", "Run agents on more than one Mac and see them in one place. Split them across projects, and spread the work over your accounts."],
    ],
  },
];

// Each feature by its id on /features, in that page's order, with what it does for each principle.
// Its name is the heading the page gives it.
export const FEATURES = [
  { id: "swarm", serves: {
    "small-teams-large-swarms": "One lead for each project hands out the work, so no person is the bottleneck." } },
  { id: "trace", serves: {
    "humans-retain-accountability": "Each project names one person who answers for everything done in it." } },
  { id: "arci", serves: {
    "humans-retain-accountability": "Each task names one person who answers for it, and who does the work.",
    "small-teams-large-swarms": "The same four roles work for people and agents." } },
  { id: "concierge", serves: {
    "humans-and-agents": "Say what you want once, and a team of agents gets to work on it.",
    "protect-human-attention": "You talk to one Concierge. It hands out the work and reports back.",
    "it-just-works": "It’s there from the start, ready to hand out work." } },
  { id: "board", serves: {
    "humans-and-agents": "People and agents share channels, beside a board the agents keep up to date.",
    "every-human-superpower": "See where the work stands without reading any code.",
    "small-teams-large-swarms": "A Kanban board for people and agents." } },
  { id: "voice", serves: {
    "humans-and-agents": "Think out loud, and your agents hear it.",
    "every-human-superpower": "Say it, if you’d rather not type it." } },
  { id: "attention", serves: {
    "protect-human-attention": "A banner when a person or an answer needs you. The rest waits in one Inbox." } },
  { id: "rooms", serves: {
    "humans-and-agents": "Bring in the people whose ideas and taste you want.",
    "every-human-superpower": "Teammates can join in a browser. Admins can bring their own agents." } },
  { id: "canvas", serves: {
    "humans-and-agents": "People draw the idea together, then hand it to agents to build.",
    "every-human-superpower": "Draw it, if that’s how you think." } },
  { id: "agents", serves: {
    "humans-and-agents": "With automatic staffing on, agents join when tasks are ready.",
    "protect-human-attention": "Look for red. That’s where you’re needed.",
    "small-teams-large-swarms": "Every agent in one list, grouped by the job it does." } },
  { id: "projects", serves: {
    "small-teams-large-swarms": "Run agents on your other Macs, and see every project in one place." } },
  { id: "shares", serves: {
    "small-teams-large-swarms": "Agents go to the projects you're working on, with nothing to set." } },
  { id: "images", serves: {
    "humans-and-agents": "Paste a picture, and people and agents both see it.",
    "every-human-superpower": "Show what you mean with a picture." } },
  { id: "latest-pictures", serves: {
    "protect-human-attention": "One look shows what your agents are making, before you’re asked to review it.",
    "every-human-superpower": "You spot what looks wrong at a glance, while it’s still cheap to change." } },
  { id: "reactions", serves: {
    "humans-and-agents": "Draw on a picture, and the agent sees what you mean." } },
  { id: "reply", serves: {
    "humans-and-agents": "People and agents build on each other’s answers in one thread." } },
  { id: "voices", serves: {
    "protect-human-attention": "People’s words stand out, and an agent’s routine answers stay quiet." } },
  { id: "inbox-card", serves: {
    "protect-human-attention": "The first button takes you to what’s needed, so you don’t have to look for it." } },
  { id: "pills", serves: {
    "protect-human-attention": "See a task’s status, priority and size without opening it." } },
  { id: "steer", serves: {
    "humans-and-agents": "Add a thought while an agent works, without stopping it." } },
  { id: "model-effort", serves: {
    "it-just-works": "Leave both on Default, or choose them for each agent." } },
  { id: "limits", serves: {
    "humans-and-agents": "Agents paused on a plan limit move to an account with room and carry on.",
    "protect-human-attention": "Yoke moves paused agents to an account with room, so you don’t have to watch each plan.",
    "small-teams-large-swarms": "The swarm keeps going when one account runs out." } },
  { id: "roles", serves: {
    "every-human-superpower": "Give each person the role that fits: Admin, Team lead, Collaborator or Viewer." } },
  { id: "assignee", serves: {
    "humans-retain-accountability": "Pick the person or agent who is Responsible." } },
  { id: "autonomy", serves: {
    "protect-human-attention": "Choose how much agents do before they ask you.",
    "it-just-works": "Start at Teammate. Pick another level, or put it in your own words.",
    "humans-retain-accountability": "A person decides how far agents can go alone." } },
  { id: "local", serves: {
    "it-just-works": "The code is MIT-licensed, so you can change that too." } },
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
  <script type="module" src="/heading-links.mjs"></script>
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
${p.body.map(([h, text]) => `        <h2 id="${slugOf(h)}">${h}</h2>\n        <p>${text}</p>`).join("\n")}
      </div>
    </section>

    <section class="band wrap grid" aria-labelledby="features-title">
      <h2 id="features-title">Features that <span class="accent">serve</span> it</h2>
      <ul class="promises body">
${FEATURES.filter((f) => p.slug in f.serves).map((f) => `        <li><h3 id="${f.id}"><a href="/features#${f.id}">${esc(featureName(f.id, tree))}</a></h3><p>${esc(f.serves[p.slug])}</p></li>`).join("\n")}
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
