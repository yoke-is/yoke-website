-- Download counts per release, sent daily by yoke-is/yoke's release-downloads workflow, which reads them with
-- GitHub's own token: yoke.is's unauthenticated API calls are refused from Cloudflare's shared IPs. Each
-- post replaces the whole table. `downloads` counts a release's .dmg and .zip assets; `pos` is its place in
-- GitHub's list, newest first; `received_at` is when yoke.is got the post.
CREATE TABLE release_downloads (
  tag TEXT PRIMARY KEY,
  pos INTEGER NOT NULL,
  downloads INTEGER NOT NULL,
  received_at TEXT NOT NULL
);
