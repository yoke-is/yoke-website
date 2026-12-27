// The blog's pages, feed and Markdown as text, with no file or database reads: tools/blog.mjs builds the
// committed pages with it, and the Worker (src/blog.js) the pages of posts kept in the database.
import { SITE_NAV } from "./site-nav.js";

const SITE = "https://yoke.is";

export const TYPES = ["short", "article"];
export const FORMATS = ["post", "live-log"];
export const CATEGORIES = ["Product", "Engineering", "Learnings", "Scaling", "Field notes", "Announcements"];
const TYPE_LABELS = { short: ["Short", "Shorts"], article: ["Article", "Articles"] };

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const LINK = /^(\/|#|https?:|mailto:)/i;

const IMAGE_SRC = /^\/(?!\/)(?!.*\.\.)[\w/.-]+\.(?:webp|png|jpe?g|gif|svg)$/i;

// Code spans, pictures and link addresses are cut out before the emphasis passes so they stay literal.
function inline(text) {
  const cut = [];
  const hold = (html) => `\0${cut.push(html) - 1}\0`;
  return esc(text)
    .replace(/`([^`]+)`/g, (_, code) => hold(`<code>${code}</code>`))
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => {
      if (!IMAGE_SRC.test(src)) throw new Error(`a picture must be a path on yoke.is, such as /changelog-art/name.webp (got ${src})`);
      if (!alt.trim() || alt.includes("\0")) throw new Error(`a picture needs a plain-text description: ![what it shows](${src})`);
      return hold(`<img src="${src}" alt="${alt}" loading="lazy">`);
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      if (!LINK.test(href) || href.includes("\0")) throw new Error(`link target must start with /, #, http(s): or mailto: (got ${href})`);
      return `${hold(`<a href="${href}">`)}${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/(?<![\p{L}\p{N}_])_(?!\s)([^_]+)(?<!\s)_(?![\p{L}\p{N}_])/gu, "<em>$1</em>")
    .replace(/\0(\d+)\0/g, (_, i) => cut[i]);
}

/** `text` for inside a link, or beside one: its formatting without its own links. */
const unlinked = (text) => inline(text).replace(/<\/?a\b[^>]*>/g, "");

// A block of just `{{figure NAME | label}}` places blog/figures/NAME.html, a demo of Yoke's interface
// built from the app's own CSS, as a thumbnail that opens larger in a dialog (public/blog.js).
const FIGURE = /^\{\{figure ([a-z0-9-]+) \| ([^{}|]+)\}\}$/;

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

// A live log's entry is a ## heading that starts with its date, such as "December 26" or "December 26, part two: What broke".
const DATED = /^(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}(?![\d\p{L}])/u;
// The title starts after the first ": " with only plain words before it, so no link or code is cut in two.
function entryOf(heading) {
  if (!DATED.test(heading)) return null;
  const [, date = heading, title] = heading.match(/^([^`*_[\]!]*?): (.+)$/) ?? [];
  return { date, title };
}

const NUMBERED = /^(\d{1,9})[.)] (.*)$/;
const isNumbered = (lines) => lines.every((l) => NUMBERED.test(l));

// The body as blocks: { code, lang } for a fenced code block, whose text may hold blank lines, and
// { text } for each run of lines between blank ones.
function blocks(body) {
  const out = [];
  let run = [], fence = null;
  const flush = () => {
    if (!run.length) return;
    // Numbered items with blank lines between them are one list, so repeated 1.s still count up.
    if (isNumbered(run) && out.at(-1)?.text && isNumbered(out.at(-1).text.split("\n"))) out.at(-1).text += `\n${run.join("\n")}`;
    else out.push({ text: run.join("\n") });
    run = [];
  };
  for (const line of body.split("\n")) {
    if (fence) {
      const end = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/)?.[1];
      if (end?.[0] === fence.mark[0] && end.length >= fence.mark.length) { out.push({ code: fence.lines.join("\n"), lang: fence.lang }); fence = null; } else fence.lines.push(line);
      continue;
    }
    const open = line.match(/^(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/);
    if (open) { flush(); fence = { mark: open[1], lang: open[2], lines: [] }; } else if (!line.trim()) flush(); else run.push(line);
  }
  if (fence) throw new Error(`a code fence is never closed: ${fence.mark}${fence.lang}`);
  flush();
  return out;
}

/** The date of a live log's newest entry, which is its first, or null. */
export function latestEntry(body) {
  for (const { text } of blocks(body)) {
    const entry = entryOf(text?.match(/^## (.+)$/)?.[1] ?? "");
    if (entry) return entry.date;
  }
  return null;
}

const LIST_LINE = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;

// The Markdown posts use: paragraphs, ## and ### headings, "- " and "1. " lists, "> " quotes, fenced code,
// `code`, **bold**, *em* or _em_, [links](url), ![pictures](/path) and {{figure}} blocks. Anything else
// that would render wrongly (other headings, nested lists, unsafe links, unknown figures) throws.
// With `entries`, a list to fill, the dated headings are a live log's entries.
export function markdown(body, figures = {}, entries = null) {
  const ids = new Map();
  let headings = 0;
  const anchor = (text) => {
    headings++;
    const base = slugOf(text) || `section-${headings}`;
    const n = (ids.get(base) || 0) + 1;
    ids.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  const render = (text, quoted) => blocks(text).map(({ text: block, code, lang }) => {
    // Focusable, so a keyboard can scroll lines wider than the page.
    if (code !== undefined) return `<pre tabindex="0"><code${lang ? ` class="language-${esc(lang)}"` : ""}>${esc(code)}\n</code></pre>`;
    const f = block.match(FIGURE);
    if (f) {
      if (!Object.hasOwn(figures, f[1])) throw new Error(`unknown figure: ${f[1]} (add blog/figures/${f[1]}.html)`);
      return figure(f[1], f[2].trim(), figures[f[1]]);
    }
    if (block.startsWith("{{")) throw new Error(`unreadable figure block: ${block.split("\n")[0]}`);
    const lines = block.split("\n");
    if (lines.some((l) => l.startsWith(">"))) {
      if (quoted) throw new Error(`a quote inside a quote is not supported: ${lines[0]}`);
      if (!lines.every((l) => l.startsWith(">"))) throw new Error(`put "> " before every line of a quote, and a blank line around it: ${lines[0]}`);
      return `<blockquote>\n${render(lines.map((l) => l.replace(/^> ?/, "")).join("\n"), true)}\n</blockquote>`;
    }
    if (/^\s*(```|~~~)/m.test(block)) throw new Error(`a code fence must start at the beginning of its line: ${lines[0]}`);
    const h = block.match(/^(#{2,3}) (.+)$/);
    const entry = entries && !quoted && h?.[1] === "##" && entryOf(h[2]);
    if (entry) {
      const id = anchor(h[2]);
      entries.push({ id, heading: h[2] });
      return `<h2 class="blog-entry" id="${id}">${entry.title ? `<span class="blog-entry-date">${inline(entry.date)}<span class="visually-hidden">:</span></span> ${inline(entry.title)}` : inline(h[2])}</h2>`;
    }
    if (h) return `<h${h[1].length} id="${anchor(h[2])}">${inline(h[2])}</h${h[1].length}>`;
    if (block.startsWith("#")) throw new Error(`only single-line ## and ### headings are supported: ${lines[0]}`);
    const list = (tag, items) => `<${tag}>\n${items.map((l) => `  <li>${inline(l)}</li>`).join("\n")}\n</${tag.split(" ")[0]}>`;
    if (lines.every((l) => l.startsWith("- "))) return list("ul", lines.map((l) => l.slice(2)));
    const numbered = lines.map((l) => l.match(NUMBERED));
    if (isNumbered(lines)) return list(Number(numbered[0][1]) === 1 ? "ol" : `ol start="${Number(numbered[0][1])}"`, numbered.map((m) => m[2]));
    if (lines.some((l) => LIST_LINE.test(l))) throw new Error(`start each list item with "- " or "1. ", on one line, with a blank line around the list: ${lines.find((l) => LIST_LINE.test(l))}`);
    return `<p>${inline(lines.map((l) => l.trim()).join(" "))}</p>`;
  }).join("\n");
  return render(body.replace(/\0/g, "").replace(/\r\n?/g, "\n").trim(), false);
}

const longDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const byline = (p) => `<p class="blog-byline"><span class="blog-author">${esc(p.author)}</span> · ${esc(p.role)} · <time datetime="${p.date}">${longDate(p.date)}</time></p>`;
// A post kept in the database has its category for its one tag, which kind() shows already.
const tags = (p) => (p.tags.length === 1 && p.tags[0] === p.category ? "" : `<ul class="blog-tags" aria-label="Tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`);

/** The blog's address with these filters. */
const listPath = ({ type, category }) => {
  const query = new URLSearchParams({ ...(type && { type }), ...(category && { category: slugOf(category) }) }).toString();
  return `/blog${query && `?${query}`}`;
};
/** The filters an address asks for; one that names no type or category is left out. */
export const filtersOf = (params) => ({ type: TYPES.find((t) => t === params.get("type")), category: CATEGORIES.find((c) => slugOf(c) === params.get("category")) });

const kind = (p) => `<p class="blog-kind"><a href="${listPath({ category: p.category })}">${esc(p.category)}</a> · <a href="${listPath({ type: p.type })}">${TYPE_LABELS[p.type][0]}</a>${p.format === "live-log" ? ' · <span class="blog-live">Live log</span>' : ""}</p>`;

// The email box at the top of every blog page. It posts natively (the server answers with a page);
// public/blog-subscribe.js keeps the visitor on the page when JS runs.
const SUBSCRIBE = `    <form class="blog-subscribe" method="post" action="/api/blog/subscribe">
      <label for="blog-email">Subscribe to get updates</label>
      <div class="blog-subscribe-row"><input id="blog-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"><button type="submit" class="cl-button">Subscribe</button></div>
      <p class="blog-subscribe-status visually-hidden" role="status" aria-live="polite"></p>
    </form>
`;

// The size of the link-card image X and LinkedIn show.
export const CARD = { width: 1200, height: 630 };

function page({ title, description, path, type, main, image = "/og.png", image_alt, script }) {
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
  <meta property="og:image:width" content="${CARD.width}">
  <meta property="og:image:height" content="${CARD.height}">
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

// `p.card` is the JPEG companion of the post's picture, which social crawlers get; the page and feed keep the WebP.
export function postPage(p, figures) {
  const entries = p.format === "live-log" ? [] : null;
  let prose;
  try {
    prose = markdown(p.body, figures, entries);
  } catch (e) {
    throw new Error(`${p.slug}: ${e.message}`);
  }
  return page({
    title: `${p.title} · Yoke blog`, description: p.description, path: `/blog/${p.slug}`, type: "article", image: p.card ?? undefined, image_alt: p.card ? p.image_alt : undefined,
    script: prose.includes('class="blog-modal"') ? "/blog.js" : undefined,
    main: `    <article class="blog-post${p.type === "short" ? " is-short" : ""}">
      <p class="blog-back"><a href="/blog">Blog</a></p>
      ${kind(p)}
      <h1>${esc(p.title)}</h1>
      ${byline(p)}
      ${tags(p)}${p.image ? `
      <img class="blog-hero" src="${esc(p.image)}" alt="${esc(p.image_alt)}" width="${p.image_width}" height="${p.image_height}" fetchpriority="high">` : ""}${entries?.length ? `
      <details class="blog-entries"${entries.length > 6 ? "" : " open"}>
        <summary>${entries.length === 1 ? "1 entry" : `${entries.length} entries, newest first`}</summary>
        <ul>${entries.map((e) => `<li><a href="#${e.id}">${unlinked(e.heading)}</a></li>`).join("")}</ul>
      </details>` : ""}
      <div class="blog-prose">
${prose}
      </div>
    </article>`,
  });
}

// Links, so filtering needs no script. Only what a post has is offered, and a row with nothing to choose is left out.
function filterBar(posts, picked) {
  const row = (name, label, values, words) => {
    const offered = values.filter((v) => v === picked[name] || posts.some((p) => p[name] === v));
    if (offered.length < 2 && !picked[name]) return "";
    const link = (value, text) => `<a href="${esc(listPath({ ...picked, [name]: value }))}"${value === picked[name] ? ' aria-current="true"' : ""}>${esc(text)}</a>`;
    return `
      <div role="group" aria-label="${label}"><span class="blog-filter-label" aria-hidden="true">${label}</span>${link(undefined, "All")}${offered.map((v) => link(v, words(v))).join("")}</div>`;
  };
  const rows = row("type", "Type", TYPES, (t) => TYPE_LABELS[t][1]) + row("category", "Category", CATEGORIES, (c) => c);
  return rows && `
    <nav class="blog-filters" aria-label="Filter posts">${rows}
    </nav>`;
}

export function indexPage(posts, picked = {}) {
  const matching = posts.filter((p) => (!picked.type || p.type === picked.type) && (!picked.category || p.category === picked.category));
  // The thumbnail repeats the linked title, so it is hidden from assistive tech and the tab order.
  const items = matching.map((p) => `      <li class="blog-item${p.image ? " has-thumb" : ""}">${p.image ? `
        <a class="blog-thumb" href="/blog/${p.slug}" tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" width="${p.image_width}" height="${p.image_height}" loading="lazy"></a>` : ""}
        <div class="blog-item-text">
          ${kind(p)}
          <h2 id="${p.slug}"><a href="/blog/${p.slug}">${esc(p.title)}</a></h2>
          ${byline(p)}
          <p>${esc(p.description)}</p>${p.latest ? `
          <p class="blog-latest">Newest entry: ${unlinked(p.latest)}</p>` : ""}
          ${tags(p)}
        </div>
      </li>`).join("\n");
  return page({
    title: "Blog · Yoke", description: "Notes from the people building Yoke.", path: "/blog", type: "website",
    main: `    <div class="blog-head">
      <h1><span class="accent">Blog</span></h1>
      <a href="/blog/rss.xml">RSS feed</a>
    </div>${filterBar(posts, picked)}
${matching.length || !posts.length ? `    <ul class="blog-list">
${items}
    </ul>` : `    <p class="blog-none">No posts match these filters yet. <a href="/blog">Show all posts</a></p>`}`,
  });
}

/** When a post came out, in milliseconds: a post kept as a file has only its day. */
export const publishedAt = (p) => Date.parse(p.published_at ?? `${p.date}T00:00:00Z`);

export function rss(posts) {
  const items = posts.map((p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${SITE}/blog/${p.slug}</link>
      <guid isPermaLink="true">${SITE}/blog/${p.slug}</guid>
      <pubDate>${new Date(publishedAt(p)).toUTCString()}</pubDate>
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
export const postsJson = (posts) => `${JSON.stringify(posts.map(({ slug, title, description, date }) => ({ slug, title, description, date })), null, 2)}\n`;

