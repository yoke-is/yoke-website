-- App logs behind a secret link (src/logs.js, yoke.is/logs/<token>). Neither token is stored, only a hash
-- of each, and the text is encrypted with a key made from the link's own token, so a row, or a backup of
-- one, can't be read without the link. Rows go at expires_at, or at once when the person deletes the link.
CREATE TABLE IF NOT EXISTS logs (
  id TEXT PRIMARY KEY,           -- hash of the link's token
  delete_hash TEXT NOT NULL,     -- hash of the token that deletes it, which the link doesn't carry
  iv TEXT NOT NULL,              -- base64
  text TEXT NOT NULL,            -- base64 AES-GCM ciphertext
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_expires ON logs (expires_at);
CREATE INDEX IF NOT EXISTS idx_logs_ip ON logs (ip_hash, expires_at);
