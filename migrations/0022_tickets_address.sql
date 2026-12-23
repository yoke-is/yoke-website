-- A person's list of tickets takes the newest ones made signed out to each address of theirs
-- (src/support.js myTickets) straight from this index. Without it the list is the same, only slower.
CREATE INDEX IF NOT EXISTS idx_tickets_address ON tickets (email, updated_at) WHERE user_id IS NULL;
