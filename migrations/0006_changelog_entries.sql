-- The changelog's entries, one per user-facing change on yoke-is/yoke's main, written by that repo's
-- changelog-sync workflow and posted to /api/changelog/entries. A commit judged not user-facing goes in
-- changelog_skipped, so it is never sent to the model again. notified_at is set once subscribers have
-- been emailed about the entry; a backfill sets it on insert so history never emails.
CREATE TABLE IF NOT EXISTS changelog_entries (
  sha TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  pr INTEGER,
  shipped_at TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  bullets TEXT NOT NULL DEFAULT '[]',      -- JSON array of strings
  change_type TEXT NOT NULL,               -- feature | enhancement | bug_fix
  categories TEXT NOT NULL DEFAULT '[]',   -- JSON array of area slugs
  created_at TEXT NOT NULL,
  notified_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_changelog_shipped ON changelog_entries (shipped_at);
CREATE INDEX IF NOT EXISTS idx_changelog_unnotified ON changelog_entries (notified_at) WHERE notified_at IS NULL;

CREATE TABLE IF NOT EXISTS changelog_skipped (
  sha TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
