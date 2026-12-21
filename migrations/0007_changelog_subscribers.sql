-- Changelog email subscribers. Subscribing sends a confirm link; nothing else is sent until it's used.
-- `token` is random and private: it is the confirm and unsubscribe link, so no sign-in is needed.
-- `sent_through` is the subscriber's place in changelog_entries (an entry's created_at, when yoke.is
-- received it): entries received later are news to them. Confirming sets it to the latest, so nobody is
-- mailed what shipped before they joined.
-- No raw IPs: ip_hash is SHA-256 of (secret salt, IP), as in the waitlist.
CREATE TABLE IF NOT EXISTS changelog_subscribers (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
  created_at TEXT NOT NULL,
  confirm_sent_at TEXT,
  confirmed_at TEXT,
  unsubscribed_at TEXT,
  sent_through TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_changelog_subscribers_confirmed ON changelog_subscribers (status) WHERE status = 'confirmed';
