-- X's OAuth 2.0 tokens for posting as @yoke_software (src/changelog-x.js). X rotates the refresh
-- token on every refresh, so the latest one lives here, not in a secret. `seed` is the SHA-256 of
-- the X_REFRESH_TOKEN secret it descends from: putting a new secret (a fresh authorization by
-- tools/x-authorize.mjs) makes the Worker start over from that one. The access token is cached
-- until shortly before it expires. Both tokens are stored as plain text, as the Worker must read
-- them: anyone who can read this D1 database can post as the account until the next authorization.
CREATE TABLE x_oauth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seed TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  access_token TEXT,
  access_expires_at TEXT,
  updated_at TEXT NOT NULL
);
