-- Who shipped each changelog entry, sent by yoke-is/yoke's changelog-sync workflow (scripts/changelog/credits.mjs
-- there holds the rule). contributors is a JSON array of contributor ids; an empty one means the person
-- isn't known. rule names the version of the rule that gave the credit, so a new rule goes over every entry.
CREATE TABLE IF NOT EXISTS changelog_credits (
  sha TEXT PRIMARY KEY,
  contributors TEXT NOT NULL,
  rule TEXT NOT NULL
);

-- A contributor's public id ("gh-" and their GitHub account number) and that account's current name.
CREATE TABLE IF NOT EXISTS changelog_contributors (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL
);
