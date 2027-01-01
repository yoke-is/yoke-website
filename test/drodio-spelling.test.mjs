// DROdio's name is spelled with capitals wherever people read it. The GitHub login, drodio, stays as it is in
// links, ids and data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { d1 } from "./d1.mjs";

const ROOT = new URL("../", import.meta.url);
// The login on its own, not part of an address, a path or a longer id.
const BARE = /(?<![\w/.-])drodio(?![\w/@-]|\.\w)/;
const linesWith = (text) => text.split("\n").flatMap((line, i) => (BARE.test(line) ? [i + 1] : []));
// What a page says: its text, and the attributes a browser or screen reader reads out.
const said = (html) => [html.replace(/<(script|style)\b.*?<\/\1>/gs, "").replace(/<[^>]*>/g, "\n"), ...[...html.matchAll(/\s(?:aria-label|title|alt|content|placeholder)="([^"]*)"/g)].map((m) => m[1])].join("\n");

test("DROdio's spelling: what counts as the name in lower case, and what is only the login", () => {
  for (const s of ["by drodio", "@drodio", "Thanks, drodio."]) assert.deepEqual(linesWith(s), [1], s);
  for (const s of ["https://github.com/drodio", "drodio/sparkle", "me@drodio.com", "drodio.com", "contributor-drodio", "DROdio"]) assert.deepEqual(linesWith(s), [], s);
  assert.deepEqual(linesWith(said('<a href="/x?by=drodio">DROdio</a>')), []);
  assert.deepEqual(linesWith(said('<a aria-label="by drodio">DROdio</a>')).length, 1);
});

test("DROdio's spelling: no page, post or message is written with the lower case name", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "public", "blog", "src", "README.md"], { cwd: ROOT, encoding: "utf8" }).split("\0")
    .filter((f) => /\.(html|md|txt|json|xml|js|mjs)$/.test(f) && !f.startsWith("public/vendor/"));
  assert.ok(files.length > 80, `${files.length} files`);
  assert.deepEqual(files.flatMap((f) => linesWith(readFileSync(new URL(f, ROOT), "utf8")).map((n) => `${f}:${n}`)), []);
});

test("DROdio's spelling: the Contributors page and the changelog's menu say DROdio, and link to the login", async () => {
  const TOKEN = "t".repeat(40), sha = "a".repeat(40);
  const env = { ASSETS: { fetch: async () => new Response("asset", { status: 404 }) }, DB: d1(["0002_releases_cache.sql", "0006_changelog_entries.sql", "0024_changelog_credits.sql"]), CHANGELOG_TOKEN: TOKEN };
  env.DB.db.prepare("INSERT INTO releases_cache (id, json, fetched_at) VALUES (1, '[]', '9999-01-01T00:00:00Z')").run();
  const call = (path, init) => worker.fetch(new Request(`https://yoke.is${path}`, init), env, { waitUntil() {} });
  const post = async (path, body) => assert.equal((await call(path, { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(body) })).status, 200);
  await post("/api/changelog/entries", { entries: [{ sha, title: "A change", summary: "It works.", categories: ["board"], shippedAt: "2026-12-20T20:00:00Z", changeType: "feature" }] });
  await post("/api/changelog/credits", { rule: "r1", credits: [{ sha, contributors: [{ id: "gh-838698", login: "drodio" }] }] });

  const people = await (await call("/contributors")).text();
  assert.match(people, /<h2 id="contributor-drodio"><a href="https:\/\/github\.com\/drodio">DROdio<\/a><\/h2>/);
  assert.match(people, /aria-label="Changes by DROdio each day/);
  assert.match(people, /1 change shipped<span class="visually-hidden"> by DROdio</);
  assert.deepEqual(linesWith(said(people)), []);
  for (const path of ["/changelog", "/changelog?contributor=gh-838698"]) {
    const page = await (await call(path)).text();
    assert.match(page, /<option value="gh-838698"[^>]*>DROdio<\/option>/, path);
    assert.deepEqual(linesWith(said(page)), [], path);
  }
  assert.deepEqual((await (await call("/changelog/contributors.json")).json()).contributors, [{ id: "gh-838698", login: "drodio" }], "the data keeps the login");
});
