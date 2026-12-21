-- Topics on the one email list. Each is 'none' (never asked), 'asked' (asked, waiting on the confirm
-- link) or 'on'. A topic is mailed only when it is 'on' and the address is confirmed, so asking for a
-- second topic from a confirmed address takes a fresh confirm click before anything is sent.
-- Additive: code that predates this still inserts changelog subscribers, who default to changelog 'on'
-- (their status gates delivery as before) and blog 'none'.
ALTER TABLE changelog_subscribers ADD COLUMN changelog TEXT NOT NULL DEFAULT 'on' CHECK (changelog IN ('none', 'asked', 'on'));
ALTER TABLE changelog_subscribers ADD COLUMN blog TEXT NOT NULL DEFAULT 'none' CHECK (blog IN ('none', 'asked', 'on'));
-- The subscriber's place in blog_posts: posts first seen after it are news to them.
ALTER TABLE changelog_subscribers ADD COLUMN blog_sent_through TEXT NOT NULL DEFAULT '';

-- Every published post, by slug, recorded the first time the deployed /blog/posts.json lists it.
-- A slug is mailed once, so editing a post (same slug) never sends it again. first_seen_at = '' marks
-- a post that is history (live before blog mail was switched on, or already old when first seen):
-- recorded, never mailed.
CREATE TABLE IF NOT EXISTS blog_posts (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  first_seen_at TEXT NOT NULL
);

-- Set by the first enabled run: posts live before it are history.
CREATE TABLE IF NOT EXISTS blog_mail_activation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at TEXT NOT NULL
);
