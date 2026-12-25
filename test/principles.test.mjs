// Run: node --test test/principles.test.mjs — the design principles' pages, and the pills on /features that open them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { FEATURES, PRINCIPLES, build, featureName, pathOf, withPills } from "../tools/principles.mjs";

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), "utf8");
const built = build();

test("principles: the committed pages and /features' pills match a fresh build (run node tools/principles.mjs)", () => {
  for (const [path, text] of Object.entries(built)) assert.equal(read(path), text, path);
  assert.deepEqual(readdirSync(new URL("../public/principles/", import.meta.url)).sort(), PRINCIPLES.map((p) => `${p.slug}.html`).sort());
  assert.equal(withPills(built["features.html"]), built["features.html"], "building twice adds no second pills");
});

test("principles: the home page links exactly the ones with a page, by the same names", () => {
  const list = read("index.html").match(/<ul class="promises body">[\s\S]*?<\/ul>/)[0];
  const links = [...list.matchAll(/<h3 id="[^"]+"><a href="([^"]+)">([^<]+)<\/a><\/h3>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(links, PRINCIPLES.map((p) => [pathOf(p), p.name]));
  assert.match(read("index.html"), /<section [^>]*id="principles"/, "where the pages' link back lands");
});

test("principles: a feature's pills open the principles it serves, and each of those pages lists the feature", () => {
  const features = read("features.html");
  const order = FEATURES.map((f) => features.search(new RegExp(`<(section|article) [^>]*id="${f.id}"`)));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "in the page's order");
  for (const [i, f] of FEATURES.entries()) {
    const pills = features.slice(order[i]).match(/<p class="serves">.*<\/p>/)[0];
    assert.deepEqual([...pills.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), PRINCIPLES.filter((p) => p.slug in f.serves).map(pathOf), f.id);
  }
  assert.equal(features.match(/class="serves"/g).length, FEATURES.length, "no other feature has pills");
  for (const p of PRINCIPLES) {
    const listed = [...read(`${pathOf(p).slice(1)}.html`).matchAll(/<h3 id="[^"]+"><a href="\/features#([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(listed, FEATURES.filter((f) => p.slug in f.serves).map((f) => [f.id, featureName(f.id)]), p.slug);
    assert.ok(listed.length, `${p.slug} has features`);
  }
});

test("principles: a feature or principle that doesn't exist stops the build", () => {
  assert.throws(() => withPills(read("features.html"), [{ id: "nowhere", serves: { "humans-and-agents": "x" } }]), /no "nowhere"/);
  assert.throws(() => withPills(read("features.html"), [{ id: "voice", serves: { nothing: "x" } }]), /no principle "nothing"/);
});

test("principles: the accountability page says what the audit log leaves out", () => {
  const page = read("principles/humans-retain-accountability.html");
  assert.match(page, /audit log[^<]*messages, answers and approvals[^<]*Merges and pushes aren’t in it yet\./);
});
