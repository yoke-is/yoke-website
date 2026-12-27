-- Blog posts kept in the database (src/blog-posts.js); posts in blog/*.md stay files. blog_posts is only
-- the record of what was emailed. A post's slug is frozen once first_published_at is set. Readers see
-- published_revision while status is 'published'; the post's page is up from the moment it is published,
-- and lists, the feed, email and social posts take it from window_ends_at.
CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished')),
  published_revision INTEGER,
  first_published_at TEXT,
  published_at TEXT,
  window_ends_at TEXT,
  status_by_github_id INTEGER,
  status_at TEXT,
  created_at TEXT NOT NULL,
  CHECK (status = 'draft' OR (published_revision IS NOT NULL AND first_published_at IS NOT NULL AND published_at IS NOT NULL AND window_ends_at IS NOT NULL))
);

-- Every saved version, never changed after. All a reader sees but the slug and date is here, so saving a
-- draft of a public post changes nothing on the site. A revision is by a person, or by an agent's token.
CREATE TABLE post_revisions (
  post_id TEXT NOT NULL REFERENCES posts(id),
  number INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('short', 'article')),
  format TEXT NOT NULL CHECK (format IN ('post', 'live-log')),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  body TEXT NOT NULL,
  author_github_id INTEGER NOT NULL,
  author TEXT NOT NULL,
  role TEXT NOT NULL,
  image TEXT,
  image_alt TEXT,
  image_width INTEGER,
  image_height INTEGER,
  card TEXT,
  by_github_id INTEGER,
  by_agent_token TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, number),
  CHECK ((by_github_id IS NULL) <> (by_agent_token IS NULL)),
  CHECK (image IS NULL OR (image_alt IS NOT NULL AND image_width IS NOT NULL AND image_height IS NOT NULL))
);
