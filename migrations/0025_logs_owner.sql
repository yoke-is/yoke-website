-- The account that made each log link (src/logs.js), so its limit counts by account and an admin can remove
-- what one account stored. A user id counts only with its issuer, as in 0015. Links made before this have
-- neither and expire within 7 days of being made.
ALTER TABLE logs ADD COLUMN issuer TEXT;
ALTER TABLE logs ADD COLUMN user_id TEXT;
-- Nothing counts by address any more.
DROP INDEX IF EXISTS idx_logs_ip;
CREATE INDEX IF NOT EXISTS idx_logs_owner ON logs (issuer, user_id, expires_at);
