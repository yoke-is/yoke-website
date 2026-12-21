import { test } from "node:test";
import assert from "node:assert/strict";
import { githubError } from "../src/github.js";

const rateLimited = () => new Response(JSON.stringify({ message: "API rate limit exceeded for 104.28.0.1." }), {
  status: 403, headers: { "x-ratelimit-limit": "60", "x-ratelimit-remaining": "0" },
});

test("a GitHub 403 names its cause and the calls left", async () => {
  const err = await githubError("GitHub releases", rateLimited());
  assert.equal(err.message, "GitHub releases: HTTP 403 (API rate limit exceeded for 104.28.0.1.; 0 of 60 API calls left)");
});

test("a GitHub error without a JSON body still gives the status", async () => {
  assert.equal((await githubError("GitHub release", new Response("<html>", { status: 502 }))).message, "GitHub release: HTTP 502");
});
