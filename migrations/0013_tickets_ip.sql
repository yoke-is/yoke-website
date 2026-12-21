-- The ticket confirmation cap counts a sender's confirmations by IP hash (src/tickets.js) on every
-- new ticket; this keeps that count off a full scan.
CREATE INDEX IF NOT EXISTS idx_tickets_ip ON tickets (ip_hash, created_at);
