-- Email registration preferences are explicit; old waitlist addresses are never opted in.
CREATE TABLE signups (
  email TEXT PRIMARY KEY,
  initial_updates INTEGER NOT NULL CHECK (initial_updates IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  ip_hash TEXT NOT NULL
);
-- Keep the original message across retries, including an interrupted send. The provider's
-- idempotency key identifies this delivery; a lease prevents two cron runs sending at once.
CREATE TABLE release_mail (
  subscriber_id INTEGER NOT NULL REFERENCES changelog_subscribers(id),
  tag TEXT NOT NULL,
  message TEXT NOT NULL,
  claimed_at TEXT,
  attempted_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at TEXT,
  sent_at TEXT,
  PRIMARY KEY (subscriber_id, tag)
);

-- Set on the first explicitly enabled poll, so disabled deployments never build a mail backlog.
CREATE TABLE release_mail_activation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at TEXT NOT NULL
);
