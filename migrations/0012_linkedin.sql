-- Posts to Yoke's LinkedIn page (src/changelog-linkedin.js), kept apart from X's so each network has
-- its own history and its own first live run. Same shape as x_posts and x_post_activation (0010_x_posts.sql):
-- `text` is the frozen post (JSON: line, link, card title and description).
CREATE TABLE linkedin_posts (
  kind TEXT NOT NULL CHECK (kind IN ('changelog', 'blog')),
  key TEXT NOT NULL,
  text TEXT NOT NULL,
  history INTEGER NOT NULL DEFAULT 0 CHECK (history IN (0, 1)),
  claimed_at TEXT,
  attempted_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at TEXT,
  posted_at TEXT,
  post_id TEXT,
  PRIMARY KEY (kind, key)
);

CREATE TABLE linkedin_post_activation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at TEXT NOT NULL
);

-- LinkedIn's OAuth tokens. `seed` is the SHA-256 of the LINKEDIN_REFRESH_TOKEN secret they descend
-- from, so a new sign-in starts over. Stored as plain text, as the Worker must read them: anyone who
-- can read this database can post to the page until the token expires or the app is revoked.
CREATE TABLE linkedin_oauth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seed TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  access_token TEXT,
  access_expires_at TEXT,
  updated_at TEXT NOT NULL
);
