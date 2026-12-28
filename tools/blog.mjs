// Builds the blog from blog/*.md: public/blog.html (the index), public/blog/<slug>.html (one per
// post), public/blog/rss.xml, public/blog/posts.json and public/blog/files.json (what the Worker merges
// with the posts in the database, src/blog-posts.js). Run `node tools/blog.mjs` after adding or editing a
// post and commit the output; test/blog.test.mjs fails when the committed pages differ from a fresh build.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { CARD, CATEGORIES, FORMATS, TYPES, indexPage, latestEntry, postPage, postsJson, rss } from "../src/blog-render.js";
import { webpDimensions } from "../src/webp.js";

export { markdown, plainBody, slugOf } from "../src/blog-render.js";
const ROOT = new URL("../", import.meta.url);
export const FIELDS = ["title", "description", "author", "role", "date", "type", "category", "tags"];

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
  meta.format ??= "post";
  for (const [f, allowed] of [["type", TYPES], ["format", FORMATS], ["category", CATEGORIES]]) if (!allowed.includes(meta[f])) throw new Error(`${slug}: ${f} must be one of: ${allowed.join(", ")}`);
  if (meta.image !== undefined) {
    if (typeof meta.image !== "string" || !/^\/[a-zA-Z0-9/_-]+\.webp$/.test(meta.image)) throw new Error(`${slug}: image must be a site-relative WebP path`);
    if (typeof meta.image_alt !== "string" || !meta.image_alt.trim()) throw new Error(`${slug}: image_alt is required with image`);
  }
  return { slug, ...meta, body: m[2] };
}

export function loadFigures(dir = new URL("blog/figures/", ROOT)) {
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => [f.slice(0, -5), readFileSync(new URL(f, dir), "utf8").trim()]));
}

// The link-card image X and LinkedIn show: a PNG or JPEG of exactly CARD.width x CARD.height.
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

export const imageDimensions = (path) => webpDimensions(readFileSync(new URL(`public${path}`, ROOT)), path);

export function loadPosts(dir = new URL("blog/", ROOT)) {
  return readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => parsePost(readFileSync(new URL(f, dir), "utf8"), f.slice(0, -3)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

// Every generated file, keyed by its path under public/.
export function build(sources = loadPosts(), figures = loadFigures()) {
  cardDimensions("/og.png");
  const posts = sources.map((p) => {
    if (!p.image) return p;
    const { width, height } = imageDimensions(p.image);
    const card = p.image.replace(/\.webp$/, ".jpg");
    cardDimensions(card);
    return { ...p, image_width: width, image_height: height, card };
  });
  const pages = posts.map((p) => [`blog/${p.slug}.html`, postPage(p, figures)]);   // first: its errors name the post
  for (const p of posts) if (p.format === "live-log") p.latest = latestEntry(p.body);
  const files = posts.map(({ body, ...p }) => p);
  const out = { "blog.html": indexPage(posts), "blog/rss.xml": rss(posts), "blog/posts.json": postsJson(posts), "blog/files.json": `${JSON.stringify(files, null, 2)}\n` };
  return { ...out, ...Object.fromEntries(pages) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(new URL("public/blog/", ROOT), { recursive: true });
  for (const [path, text] of Object.entries(build())) {
    writeFileSync(new URL(`public/${path}`, ROOT), text);
    console.log(`public/${path}`);
  }
}
