-- A ticket made while signed in keeps the account it was made from (src/tickets.js createTicket): the
-- Clerk user id within its issuer. Both are NULL for a ticket made signed out.
ALTER TABLE tickets ADD COLUMN user_id TEXT;
ALTER TABLE tickets ADD COLUMN issuer TEXT;
CREATE INDEX IF NOT EXISTS idx_tickets_account ON tickets (issuer, user_id, updated_at);
