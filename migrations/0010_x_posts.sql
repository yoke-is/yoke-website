-- Posts to X (@yoke_software), one row per changelog entry or blog post: src/changelog-x.js.
-- `key` is the entry's sha or the blog post's URL, which edits never change, so an edited item is
-- never posted again. `text` is frozen when the row is claimed, so a retry posts the same words.
-- history = 1 marks what already existed on the first enabled run: recorded, never posted.
CREATE TABLE x_posts (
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

-- Set by the first explicitly enabled run, in the same batch that marks history.
CREATE TABLE x_post_activation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at TEXT NOT NULL
);
