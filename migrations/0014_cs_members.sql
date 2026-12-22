-- The customer success group: the accounts that answer support tickets and the messages sent to them
-- (src/support.js). Only the admin API (ADMIN_TOKEN) adds or removes one; apps and pages see a member
-- only by handle and name, never by account id. An account is a Clerk user id within its issuer.
CREATE TABLE IF NOT EXISTS cs_members (
  handle TEXT PRIMARY KEY,                -- cs_<random>, what apps and pages name the member by
  issuer TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  added_at TEXT NOT NULL,
  UNIQUE (issuer, user_id)
);
