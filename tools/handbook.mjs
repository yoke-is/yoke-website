// Writes the Operating Handbook's index (public/handbook/index.html) and the links at the foot of each
// chapter to the one before and after it. The chapters themselves are written by hand; this file holds
// only their order. Each card on the index takes its title, summary and drawing from the chapter.
// Run `node tools/handbook.mjs` after changing a chapter's opening, and `node tools/llms.mjs` after that.
// test/handbook.test.mjs fails when the committed files differ from a fresh build.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { SITE_NAV } from "../src/site-nav.js";

const DIR = new URL("../public/handbook/", import.meta.url);
const read = (slug) => readFileSync(new URL(`${slug}.html`, DIR), "utf8");

// The six principles in reading order, each with the words of its name set in amber, the line that sums
// it up and its chapters. `id` is also the principle's page,
// public/principles/<id>.html.
export const PARTS = [
  { id: "it-just-works", name: "It just works, and it’s yours to change", accent: "just works", line: "Let work move without you, and choose how far.", chapters: ["traffic-circles"] },
  { id: "humans-retain-accountability", name: "Humans retain accountability", accent: "accountability", line: "Agents do the work. A person answers for it.", chapters: ["know-your-waterline", "one-name", "open-inside"] },
  { id: "protect-human-attention", name: "Protect human attention", accent: "attention", line: "Your attention is the one thing you can’t get more of.", chapters: ["every-question", "rocks-before-sand"] },
  { id: "humans-and-agents", name: "Humans and agents, each at their best", accent: "each at their best", line: "You bring the reason. They bring the hands.", chapters: ["bring-the-pain", "draw-it-first"] },
  { id: "every-human-superpower", name: "Every human superpower", accent: "superpower", line: "Every skill your people have, technical or not, goes further with a swarm behind it.", chapters: ["say-it-back"] },
  { id: "small-teams-large-swarms", name: "Small teams, large swarms", accent: "large swarms", line: "Share what you know. Aim it well. Then add more agents.", chapters: ["correct-once", "point-then-multiply"] },
];
export const CHAPTERS = PARTS.flatMap((p) => p.chapters);

const one = (html, re, what, slug) => html.match(re)?.[1] ?? (() => { throw new Error(`tools/handbook.mjs: ${slug} has no ${what}`); })();
const opening = (slug) => {
  const html = read(slug);
  return {
    slug,
    title: one(html, /<h1>([\s\S]*?)<\/h1>/, "h1", slug).replace(/<[^>]+>/g, ""),
    heading: one(html, /<h1>([\s\S]*?)<\/h1>/, "h1", slug),
    line: one(html, /<meta name="description" content="([^"]*)"/, "description", slug),
    // Beside its title the drawing is decoration, so it loses its name, description and their ids.
    drawing: one(html, /<figure class="plate">\s*(<svg[\s\S]*?<\/svg>)/, "drawing", slug)
      .replace(/ role="img" aria-labelledby="[^"]*"/, ' aria-hidden="true" focusable="false"').replace(/\s*<(title|desc)\b[\s\S]*?<\/\1>/g, ""),
  };
};

const card = (c, n) => `          <li class="card">
            <a class="card-art" href="/handbook/${c.slug}" tabindex="-1" aria-hidden="true">${c.drawing.replace(/\n\s*/g, "")}</a>
            <p class="card-n">Chapter ${n}</p>
            <h3 id="${c.slug}"><a href="/handbook/${c.slug}">${c.heading}</a></h3>
            <p>${c.line}</p>
          </li>`;

const COVER = `          <svg viewBox="0 0 1200 600" role="img" aria-labelledby="cover-t cover-d">
            <title id="cover-t">A small team in the middle of a large swarm</title>
            <desc id="cover-d">Three people sit together in the middle, drawing. Rings of small square agents surround them. One agent has come to the people with something to say.</desc>
            <rect width="1200" height="600" fill="#F6F5F1"/>
            <g transform="translate(805 300) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFB200" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(778 402) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(702 478) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(600 505) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(498 478) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(422 402) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(395 300) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(422 197) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(497 122) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(600 95) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(702 122) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(778 197) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(897 342) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(865 441) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(801 523) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(712 578) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(610 600) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(507 585) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(415 536) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(346 459) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(307 362) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(303 258) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(335 159) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(399 77) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(488 22) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(590 0) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(693 15) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(785 64) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(854 141) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(893 238) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(999 321) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(983 416) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(944 504) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(885 581) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(287 549) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(237 467) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(207 375) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(201 279) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(217 184) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(256 96) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(315 19) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(913 51) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(963 133) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(993 225) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1100 300) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1090 398) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1062 491) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1016 578) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(184 578) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(138 491) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(110 398) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(100 300) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(110 202) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(138 109) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(184 22) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1016 22) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1062 109) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1090 202) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1199 342) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1183 440) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1153 534) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(54 548) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(20 455) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(3 357) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1 258) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(17 160) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(47 66) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1146 52) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1180 145) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <g transform="translate(1197 243) scale(0.95)"><rect x="-17" y="-17" width="34" height="34" rx="8" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-6" cy="-2" r="2.6" fill="#15140F"/><circle cx="6" cy="-2" r="2.6" fill="#15140F"/></g>
            <path d="M777 300h-34M755 290l-13 10 13 10" fill="none" stroke="#15140F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="600" cy="300" r="132" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/>
            <rect x="562" y="272" width="76" height="58" rx="6" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><path d="M574 316l14-22 12 14 9-10 15 18" fill="none" stroke="#15140F" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
            <g transform="translate(524 262) scale(1)"><circle r="34" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-11" cy="-6" r="3.6" fill="#15140F"/><circle cx="11" cy="-6" r="3.6" fill="#15140F"/><path d="M-10 8q10 10 20 0" fill="none" stroke="#15140F" stroke-width="3.4" stroke-linecap="round"/></g>
            <g transform="translate(676 262) scale(1)"><circle r="34" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-11" cy="-6" r="3.6" fill="#15140F"/><circle cx="11" cy="-6" r="3.6" fill="#15140F"/><path d="M-10 8q10 10 20 0" fill="none" stroke="#15140F" stroke-width="3.4" stroke-linecap="round"/></g>
            <g transform="translate(600 378) scale(1)"><circle r="34" fill="#FFFFFF" stroke="#15140F" stroke-width="3"/><circle cx="-11" cy="-6" r="3.6" fill="#15140F"/><circle cx="11" cy="-6" r="3.6" fill="#15140F"/><path d="M-10 8q10 10 20 0" fill="none" stroke="#15140F" stroke-width="3.4" stroke-linecap="round"/></g>
          </svg>`;

const TITLE = "The Operating Handbook";
const DESCRIPTION = "How a small team runs a large swarm of agents. Eleven short chapters, each with a picture and one thing to try on Monday.";

export function indexPage() {
  const footer = one(read(CHAPTERS[0]), /(  <footer class="site-footer[\s\S]*?<\/footer>)/, "footer", CHAPTERS[0]);
  let n = 0;
  const parts = PARTS.map((p) => `      <section class="part wrap" aria-labelledby="${p.id}">
        <div class="part-head">
          <h2 id="${p.id}">${p.name.replace(p.accent, `<span class="accent">${p.accent}</span>`)}</h2>
          <p>${p.line} <a href="/principles/${p.id}">Read the principle</a></p>
        </div>
        <ul class="cards cards-${p.chapters.length}">
${p.chapters.map((slug) => card(opening(slug), ++n)).join("\n")}
        </ul>
      </section>`).join("\n\n");
  return `<!DOCTYPE html>
<!-- Written by tools/handbook.mjs. Edit that file, not this one. -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${TITLE} · Yoke</title>
  <meta name="description" content="${DESCRIPTION}">
  <link rel="canonical" href="https://yoke.is/handbook/">
  <meta name="theme-color" content="#FFFFFF">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Yoke">
  <meta property="og:url" content="https://yoke.is/handbook/">
  <meta property="og:title" content="${TITLE}">
  <meta property="og:description" content="${DESCRIPTION}">
  <meta property="og:image" content="https://yoke.is/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/handbook.css">
  <script src="/account-nav.js" defer></script>
  <script src="/analytics.js" defer></script>
  <script type="module" src="/heading-links.mjs"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>

  <header class="site-header wrap">
    <a class="brand" href="/" aria-label="Yoke home"><img src="/logo.svg" alt="Yoke" width="77" height="44"></a>
    ${SITE_NAV}
  </header>

  <main id="main" class="handbook">
    <header class="cover wrap">
      <figure>
${COVER}
      </figure>
      <h1>The Operating <span class="accent">Handbook</span></h1>
      <p class="thesis">How a small team runs a large swarm. Eleven short chapters, each with a picture and one thing to try on Monday.</p>
    </header>

    <section class="already wrap" aria-labelledby="what-yoke-is-for">
      <h2 id="what-yoke-is-for">Yoke is for <span class="accent">materializing imagination</span></h2>
      <div>
        <p>A few of you are talking. Somebody says something, somebody else says “wait, what if”, and suddenly you can all see it. It’s a magical moment, and everyone in the room knows it. By Thursday, nobody can quite remember how it went.</p>
        <p>Yoke is for that moment. We want you to catch it while it’s warm, and make it into something you can look at, argue with and use.</p>
        <p>People and agents each bring what they’re best at. People imagine, notice, disagree and care how a thing feels. Agents take what you said and make a first version, then a fifth, and don’t mind which one you keep. You say something, they show you something, and what you see gives you the next idea. When that feedback comes while you’re still talking, far more of the idea survives.</p>
        <p>So building isn’t only for people who write code. If you write, draw, teach or keep having ideas in the bath, bring the people you like having them with. In Yoke you can <a href="/features#voice">say it out loud</a>, <a href="/features#canvas">draw it together</a> or type it, and the agents are right there to start making it.</p>
      </div>
    </section>

    <section class="already wrap" aria-labelledby="you-already-know">
      <h2 id="you-already-know">You already know how to do this</h2>
      <div>
        <p>Good companies run on a few shared principles, written down or not. People say what they want, and why. One person is responsible and accountable for the outcome, and that person runs with it, and often surprises the team with the result.</p>
        <p>When everyone in the company is a person, you can leave a lot of that vague. People ask over lunch, notice a frown and go home at six. The slow pace catches most mistakes before they spread.</p>
        <p>Agents take away the slack. They never sleep, and one becomes forty, then thousands. More and more, they work from what you meant rather than a list of steps. A fully empowered swarm rarely waits. It goes fast in whatever direction you gave it, right or wrong.</p>
        <p>So the hard part moves to the people. You have to understand what your teammates want before anyone can ask for it clearly. When two people pull different ways, a team has an awkward week. A swarm has built both by morning, and now they have to be untangled.</p>
        <p>That’s what this handbook is for. It spends little time on speed, and a lot on direction, ownership and your attention. The docs tell you which button to press. This tells you how we think you should work, and it takes sides. Most of it holds whichever agents you use.</p>
      </div>
    </section>

    <section class="already wrap" aria-labelledby="just-works">
      <h2 id="just-works">With Yoke, it <span class="accent">just works</span></h2>
      <div>
        <p>You shouldn’t have to invent a way of working before you can start. Yoke has opinions about how a swarm should run, and they’re there from the first day.</p>
        <dl class="opinions">
          <div><dt>One place to ask</dt><dd>Each project has a <a href="/features#concierge">Concierge</a>. Say what you want in plain words, and it hands out the work.</dd></div>
          <div><dt>Freedom, with a limit</dt><dd>Agents start at <a href="/features#autonomy">Teammate</a>. They’re told to go ahead with work that can be undone, and to ask before high-risk steps and medium-risk merges.</dd></div>
          <div><dt>One person answers for it</dt><dd>Every task shows <a href="/docs/chat-and-board#people">who is Accountable</a>. It’s always a person, never an agent.</dd></div>
          <div><dt>One list of what needs you</dt><dd>It waits in your <a href="/docs/chat-and-board#inbox">Inbox</a>, from all your projects. In each list there, the highest priority comes first.</dd></div>
          <div><dt>One memory</dt><dd>What you ask agents to remember stays with the project, in <a href="/docs/chat-and-board#memory">Memory</a>, and your agents read it before they work.</dd></div>
        </dl>
        <p>These are opinions, not walls. When yours are better, change the settings, rewrite what agents are told, or change the code.</p>
      </div>
    </section>

${parts}
  </main>

${footer}
</body>
</html>
`;
}

const FOOT = /\n      <nav class="chapter-nav[\s\S]*?<\/nav>(?=\n    <\/article>)/;
export function withFoot(html, slug) {
  const i = CHAPTERS.indexOf(slug);
  const link = (at, word, cls) => CHAPTERS[at] ? `\n        <a class="${cls}" href="/handbook/${CHAPTERS[at]}"><span>${word}</span> ${opening(CHAPTERS[at]).title}</a>` : "";
  const nav = `\n      <nav class="chapter-nav wrap" aria-label="Chapters">${link(i - 1, "Previous", "prev")}
        <a class="all" href="/handbook/">All chapters</a>${link(i + 1, "Next", "next")}
      </nav>`;
  return html.replace(FOOT, "").replace("\n    </article>", () => `${nav}\n    </article>`);
}

export function build() {
  const out = { "index.html": indexPage() };
  for (const slug of CHAPTERS) out[`${slug}.html`] = withFoot(read(slug), slug);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [file, text] of Object.entries(build())) writeFileSync(new URL(file, DIR), text);
  console.log(`public/handbook/index.html and the foot of ${CHAPTERS.length} chapters`);
}
