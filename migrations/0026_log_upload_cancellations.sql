-- A delete can arrive before an uncertain upload finishes. Keep only its capability hash,
-- never a token or text, until that upload's seven-day lifetime has passed.
CREATE TABLE log_upload_cancellations (delete_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL);
