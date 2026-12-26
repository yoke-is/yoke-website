// Builds the blog from blog/*.md: public/blog.html (the index), public/blog/<slug>.html (one per
// post), public/blog/rss.xml and public/blog/posts.json (read by the new-post email cron, src/blog-mail.js). Run `node tools/blog.mjs` after adding or editing a post and commit
// the output; test/blog.test.mjs fails when the committed pages differ from a fresh build.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { SITE_NAV } from "../src/site-nav.js";

const SITE = "https://yoke.is";
const ROOT = new URL("../", import.meta.url);
export const FIELDS = ["title", "description", "author", "role", "date", "tags"];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Front matter is a flat YAML map: quoted strings, a bare YYYY-MM-DD date, or a ["a", "b"] list.
export function parsePost(source, slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`${JSON.stringify(slug)}: slug must be lowercase letters, digits and hyphens`);
  const m = source.replace(/\r\n?/g, "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${slug}: missing front matter`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    if (!line.trim()) continue;
    const kv = line.match(/^([a-z_]+):\s*(.*)$/);
    if (!kv) throw new Error(`${slug}: unreadable front matter line: ${line}`);
    const [, key, value] = kv;
    const raw = value.trim();
    if (raw.startsWith("'")) throw new Error(`${slug}: front matter "${key}" uses single quotes; use double quotes`);
    try {
      meta[key] = raw.startsWith('"') || raw.startsWith("[") ? JSON.parse(raw) : raw;
    } catch (e) {
      throw new Error(`${slug}: front matter "${key}" is not valid JSON: ${e.message}`);
    }
  }
  for (const f of FIELDS) {
    const v = meta[f];
    if (v === undefined || (Array.isArray(v) ? v.length === 0 : String(v).trim() === "")) throw new Error(`${slug}: front matter is missing "${f}"`);
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(meta.date) && new Date(`${meta.date}T00:00:00Z`);
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== meta.date) throw new Error(`${slug}: date must be a real YYYY-MM-DD date`);
  if (!Array.isArray(meta.tags) || !meta.tags.every((t) => typeof t === "string" && t)) throw new Error(`${slug}: tags must be a list of strings`);
  if (meta.image !== undefined) {
    if (typeof meta.image !== "string" || !/^\/[a-zA-Z0-9/_-]+\.webp$/.test(meta.image)) throw new Error(`${slug}: image must be a site-relative WebP path`);
    if (typeof meta.image_alt !== "string" || !meta.image_alt.trim()) throw new Error(`${slug}: image_alt is required with image`);
  }
  return { slug, ...meta, body: m[2] };
}

const LINK = /^(\/|#|https?:|mailto:)/i;

// Code spans are cut out before the link and emphasis passes so their contents stay literal.
function inline(text) {
  const spans = [];
  return esc(text)
    .replace(/`([^`]+)`/g, (_, code) => `\0${spans.push(code) - 1}\0`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      if (!LINK.test(href)) throw new Error(`link target must start with /, #, http(s): or mailto: (got ${href})`);
      return `<a href="${href}">${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\0(\d+)\0/g, (_, i) => `<code>${spans[i]}</code>`);
}

// A block of just `{{figure NAME | label}}` places blog/figures/NAME.html, a demo of Yoke's interface
// built from the app's own CSS, as a thumbnail that opens larger in a dialog (public/blog.js).
const FIGURE = /^\{\{figure ([a-z0-9-]+) \| ([^{}|]+)\}\}$/;

export function loadFigures(dir = new URL("blog/figures/", ROOT)) {
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => [f.slice(0, -5), readFileSync(new URL(f, dir), "utf8").trim()]));
}

// The figure's demo is inert: it is a picture of the app, so its buttons never take focus or clicks.
function figure(name, label, html) {
  const id = `figure-${name}`;
  return `<figure class="blog-figure">
  <button type="button" class="blog-figure-open" data-figure="${id}" aria-haspopup="dialog" aria-label="Enlarge: ${esc(label)}"></button>
  <div class="blog-figure-thumb" inert>
${html}
  </div>
</figure>
<dialog class="blog-modal" id="${id}" aria-label="${esc(label)}">
  <button type="button" class="blog-modal-close" aria-label="Close" data-close>×</button>
  <div class="blog-modal-body" role="img" aria-label="${esc(label)}">
    <div inert>
${html}
    </div>
  </div>
</dialog>`;
}

// The post's text without figure blocks, for plain-text copies such as llms-full.txt.
export const plainBody = (body) => body.split(/\n{2,}/).filter((b) => !FIGURE.test(b.trim())).join("\n\n");

/** A heading's id, from its words. */
export const slugOf = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// The Markdown posts use: paragraphs, ## and ### headings, "- " lists, `code`, **bold**, *em*, [links](url)
// and {{figure}} blocks. Anything else that would render wrongly (other headings, code fences, unsafe
// links, unknown figures) throws.
export function markdown(body, figures = {}) {
  const ids = new Map();
  let headings = 0;
  const anchor = (text) => {
    headings++;
    const base = slugOf(text) || `section-${headings}`;
    const n = (ids.get(base) || 0) + 1;
    ids.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  return body.trim().split(/\n{2,}/).map((block) => {
    const f = block.match(FIGURE);
    if (f) {
      if (!Object.hasOwn(figures, f[1])) throw new Error(`unknown figure: ${f[1]} (add blog/figures/${f[1]}.html)`);
      return figure(f[1], f[2].trim(), figures[f[1]]);
    }
    if (block.startsWith("{{")) throw new Error(`unreadable figure block: ${block.split("\n")[0]}`);
    if (/^\s*(```|~~~)/m.test(block)) throw new Error(`code fences are not supported: ${block.split("\n")[0]}`);
    const h = block.match(/^(#{2,3}) (.+)$/);
    if (h) return `<h${h[1].length} id="${anchor(h[2])}">${inline(h[2])}</h${h[1].length}>`;
    if (block.startsWith("#")) throw new Error(`only single-line ## and ### headings are supported: ${block.split("\n")[0]}`);
    const lines = block.split("\n");
    if (lines.every((l) => l.startsWith("- "))) return `<ul>\n${lines.map((l) => `  <li>${inline(l.slice(2))}</li>`).join("\n")}\n</ul>`;
    return `<p>${inline(lines.map((l) => l.trim()).join(" "))}</p>`;
  }).join("\n");
}

const longDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const byline = (p) => `<p class="blog-byline"><span class="blog-author">${esc(p.author)}</span> · ${esc(p.role)} · <time datetime="${p.date}">${longDate(p.date)}</time></p>`;
const tags = (p) => `<ul class="blog-tags" aria-label="Tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;

// The email box at the top of every blog page. It posts natively (the server answers with a page);
// public/blog-subscribe.js keeps the visitor on the page when JS runs.
const SUBSCRIBE = `    <form class="blog-subscribe" method="post" action="/api/blog/subscribe">
      <label for="blog-email">Subscribe to get updates</label>
      <div class="blog-subscribe-row"><input id="blog-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"><button type="submit" class="cl-button">Subscribe</button></div>
      <p class="blog-subscribe-status visually-hidden" role="status" aria-live="polite"></p>
    </form>
`;

function page({ title, description, path, type, main, image = "/og.png", image_alt, script }) {
  const card = cardDimensions(image);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${SITE}${path}">
  <link rel="alternate" type="application/rss+xml" href="/blog/rss.xml" title="Yoke blog">
  <meta name="theme-color" content="#FFFFFF">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="Yoke">
  <meta property="og:url" content="${SITE}${path}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${SITE}${esc(image)}">
  <meta property="og:image:width" content="${card.width}">
  <meta property="og:image:height" content="${card.height}">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${SITE}${esc(image)}">${image_alt ? `
  <meta property="og:image:alt" content="${esc(image_alt)}">
  <meta name="twitter:image:alt" content="${esc(image_alt)}">` : ""}
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/blog.css">
  <script src="/account-nav.js" defer></script>
  <script type="module" src="/heading-links.mjs"></script>
  <script src="/analytics.js" defer></script>
  <script src="/blog-subscribe.js" defer></script>${script ? `
  <script src="${script}" defer></script>` : ""}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>

  <header class="site-header wrap">
    <a href="/" class="brand"><img src="/logo.svg" alt="Yoke home" width="88" height="50"></a>
    ${SITE_NAV}
  </header>

  <main id="main" class="wrap blog">
${SUBSCRIBE}${main}
  </main>

  <footer class="site-footer wrap">
    <img src="/logo.svg" alt="Yoke" width="70" height="40">
    <p><a href="/changelog">Changelog</a> · Crafted with ❤️ by <a href="/contributors">these contributors</a> · <a class="footer-x" href="https://x.com/yoke_software" aria-label="Yoke on X (@yoke_software)"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg></a></p>
  </footer>
</body>
</html>
`;
}

// The link-card image X and LinkedIn show: a PNG or JPEG of exactly CARD.width x CARD.height.
export const CARD = { width: 1200, height: 630 };
export function cardDimensions(path, data = readFileSync(new URL(`public${path}`, ROOT))) {
  let size = null;
  const png = data.length >= 24 && data.toString("ascii", 1, 4) === "PNG" && data.toString("ascii", 12, 16) === "IHDR";
  if (png) size = { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  else if (data[0] === 0xff && data[1] === 0xd8) {
    // JPEG: walk the segments to the start-of-frame marker (C0-CF, except C4 DHT, C8 and CC DAC),
    // past 0xFF fill bytes and the markers that carry no length (01, D0-D7).
    for (let i = 2; i + 1 < data.length;) {
      if (data[i] !== 0xff) break;
      const marker = data[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (i + 9 > data.length) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        size = { width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5) };
        break;
      }
      i += 2 + data.readUInt16BE(i + 2);
    }
    if (!size) throw new Error(`${path}: no JPEG frame header found`);
  }
  if (!size) throw new Error(`${path}: link-card image must be a PNG or JPEG`);
  if (size.width !== CARD.width || size.height !== CARD.height) {
    throw new Error(`${path}: link-card image is ${size.width}x${size.height}; X and LinkedIn cards need ${CARD.width}x${CARD.height}`);
  }
  return size;
}

// WebP dimensions are stored in the VP8, VP8L or extended VP8X chunk header.
export function imageDimensions(path) {
  const data = readFileSync(new URL(`public${path}`, ROOT));
  if (data.toString("ascii", 0, 4) !== "RIFF" || data.toString("ascii", 8, 12) !== "WEBP") throw new Error(`${path}: expected WebP image`);
  for (let offset = 12; offset + 8 <= data.length;) {
    const kind = data.toString("ascii", offset, offset + 4);
    const length = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + length > data.length) break;
    if (kind === "VP8 " && length >= 10) return { width: data.readUInt16LE(start + 6) & 0x3fff, height: data.readUInt16LE(start + 8) & 0x3fff };
    if (kind === "VP8L" && length >= 5) {
      const bits = data.readUInt32LE(start + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (kind === "VP8X" && length >= 10) return { width: data.readUIntLE(start + 4, 3) + 1, height: data.readUIntLE(start + 7, 3) + 1 };
    offset = start + length + (length % 2);
  }
  throw new Error(`${path}: missing WebP dimensions`);
}

function postPage(p, figures = loadFigures()) {
  const dimensions = p.image && imageDimensions(p.image);
  const socialImage = p.image?.replace(/\.webp$/, ".jpg");
  // Social crawlers receive the JPEG companion; the page and feed keep the WebP.
  if (socialImage) readFileSync(new URL(`public${socialImage}`, ROOT));
  let prose;
  try {
    prose = markdown(p.body, figures);
  } catch (e) {
    throw new Error(`${p.slug}: ${e.message}`);
  }
  return page({
    title: `${p.title} · Yoke blog`, description: p.description, path: `/blog/${p.slug}`, type: "article", image: socialImage, image_alt: p.image_alt,
    script: prose.includes('class="blog-modal"') ? "/blog.js" : undefined,
    main: `    <article class="blog-post">
      <p class="blog-back"><a href="/blog">Blog</a></p>
      <h1>${esc(p.title)}</h1>
      ${byline(p)}
      ${tags(p)}${p.image ? `
      <img class="blog-hero" src="${esc(p.image)}" alt="${esc(p.image_alt)}" width="${dimensions.width}" height="${dimensions.height}" fetchpriority="high">` : ""}
      <div class="blog-prose">
${prose}
      </div>
    </article>`,
  });
}

function indexPage(posts) {
  // The thumbnail repeats the linked title, so it is hidden from assistive tech and the tab order.
  const items = posts.map((p) => {
    const d = p.image && imageDimensions(p.image);
    return `      <li class="blog-item${p.image ? " has-thumb" : ""}">${p.image ? `
        <a class="blog-thumb" href="/blog/${p.slug}" tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" width="${d.width}" height="${d.height}" loading="lazy"></a>` : ""}
        <div class="blog-item-text">
          <h2 id="${p.slug}"><a href="/blog/${p.slug}">${esc(p.title)}</a></h2>
          ${byline(p)}
          <p>${esc(p.description)}</p>
          ${tags(p)}
        </div>
      </li>`;
  }).join("\n");
  return page({
    title: "Blog · Yoke", description: "Notes from the people building Yoke.", path: "/blog", type: "website",
    main: `    <div class="blog-head">
      <h1><span class="accent">Blog</span></h1>
      <a href="/blog/rss.xml">RSS feed</a>
    </div>
    <ul class="blog-list">
${items}
    </ul>`,
  });
}

function rss(posts) {
  const items = posts.map((p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${SITE}/blog/${p.slug}</link>
      <guid isPermaLink="true">${SITE}/blog/${p.slug}</guid>
      <pubDate>${new Date(`${p.date}T00:00:00Z`).toUTCString()}</pubDate>
      <dc:creator>${esc(p.author)}</dc:creator>
      <description>${esc(p.image ? `<img src="${SITE}${esc(p.image)}" alt="${esc(p.image_alt)}"><p>${esc(p.description)}</p>` : p.description)}</description>
${p.tags.map((t) => `      <category>${esc(t)}</category>`).join("\n")}
    </item>`).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Yoke blog</title>
    <link>${SITE}/blog</link>
    <atom:link href="${SITE}/blog/rss.xml" rel="self" type="application/rss+xml"/>
    <description>Notes from the people building Yoke.</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;
}

// Slugs are identities: the email cron mails each slug once, so renaming a published post's file
// mails it again as a new post.
const postsJson = (posts) => `${JSON.stringify(posts.map(({ slug, title, description, date }) => ({ slug, title, description, date })), null, 2)}\n`;

export function loadPosts(dir = new URL("blog/", ROOT)) {
  return readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => parsePost(readFileSync(new URL(f, dir), "utf8"), f.slice(0, -3)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

// Every generated file, keyed by its path under public/.
export function build(posts = loadPosts(), figures = loadFigures()) {
  const out = { "blog.html": indexPage(posts), "blog/rss.xml": rss(posts), "blog/posts.json": postsJson(posts) };
  for (const p of posts) out[`blog/${p.slug}.html`] = postPage(p, figures);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(new URL("public/blog/", ROOT), { recursive: true });
  for (const [path, text] of Object.entries(build())) {
    writeFileSync(new URL(`public/${path}`, ROOT), text);
    console.log(`public/${path}`);
  }
}
