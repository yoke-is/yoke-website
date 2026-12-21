// Text files served with an explicit charset. Production's static assets drop the charset and ignore a
// Content-Type set in public/_headers, so wrangler.toml's run_worker_first sends these paths through the
// Worker, which serves the asset with the type below. Worker responses don't get public/_headers either,
// so the site's other headers are set here too. test/headers.test.mjs keeps this list, wrangler.toml and
// the generated files in step.
export const TEXT_ASSETS = {
  "/llms.txt": "text/plain",
  "/llms-full.txt": "text/plain",
  "/blog/rss.xml": "application/rss+xml",
  "/docs.md": "text/markdown",
  "/features.md": "text/markdown",
  "/docs/agents.md": "text/markdown",
  "/docs/chat-and-board.md": "text/markdown",
  "/docs/install.md": "text/markdown",
  "/docs/multiplayer.md": "text/markdown",
  "/docs/privacy.md": "text/markdown",
  "/docs/projects.md": "text/markdown",
  "/docs/voice.md": "text/markdown",
  "/blog/why-im-building-yoke.md": "text/markdown",
};

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

export async function textAsset(request, env, path) {
  const asset = await env.ASSETS.fetch(request);
  const res = new Response(asset.body, asset);
  if (asset.ok) res.headers.set("content-type", `${TEXT_ASSETS[path]}; charset=utf-8`);
  res.headers.set("cache-control", "public, max-age=0, must-revalidate, no-transform");
  res.headers.set("content-security-policy", CSP);
  res.headers.set("x-content-type-options", "nosniff");
  res.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  res.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), interest-cohort=()");
  return res;
}
