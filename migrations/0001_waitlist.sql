-- Waitlist sign-ups. No raw IPs: ip_hash is SHA-256 of (secret salt, IP).
CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT ''
);
