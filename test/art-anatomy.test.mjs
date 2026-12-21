// Every drawing the site ships has passed the anatomy self-check in public/changelog-art/README.md,
// recorded in anatomy-checks.json against the exact image bytes. Replacing a drawing changes its
// hash, so a new drawing fails here until someone has looked at it and recorded a clean check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

const DIR = new URL("../public/changelog-art/", import.meta.url);
const checks = JSON.parse(readFileSync(new URL("anatomy-checks.json", DIR), "utf8"));
const sha = (f) => createHash("sha256").update(readFileSync(new URL(f, DIR))).digest("hex");

test("art: every shipped drawing has a clean anatomy check for its exact bytes", () => {
  // Everything in the folder but its notes is artwork, whatever its extension.
  const images = readdirSync(DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith(".") && !["README.md", "prompts.json", "anatomy-checks.json"].includes(e.name))
    .map((e) => e.name);
  assert.ok(images.length > 0);
  for (const f of images) {
    const c = checks.images[f];
    assert.ok(c, `${f}: no anatomy check recorded (see README, "Anatomy self-check")`);
    assert.equal(c.sha256, sha(f), `${f}: the image changed since its anatomy check; inspect it again and record a new check`);
    assert.equal(c.verdict, "clean", `${f}: verdict ${c.verdict}`);
    for (const k of ["checked", "by", "figures"]) assert.ok(String(c[k] ?? "").trim(), `${f}: ${k}`);
  }
  for (const f of Object.keys(checks.images)) assert.ok(images.includes(f), `${f}: check recorded for a file that isn't shipped`);
  for (const r of checks.rejected) assert.match(r.sha256, /^[0-9a-f]{64}$/, `rejected ${r.file}: record the drawing's SHA-256`);
  const rejected = new Set(checks.rejected.map((r) => r.sha256));
  for (const f of images) assert.ok(!rejected.has(sha(f)), `${f}: this exact drawing was rejected (${checks.rejected.find((r) => r.sha256 === sha(f))?.verdict})`);
});

test("art: the README makes the anatomy self-check a required step", () => {
  const readme = readFileSync(new URL("README.md", DIR), "utf8");
  assert.match(readme, /## Anatomy self-check \(required\)/);
  assert.match(readme, /anatomy-checks\.json/);
});
