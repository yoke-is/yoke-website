-- When a member put an answered ticket back to waiting on support (src/tickets.js setStatus), so writing
-- again doesn't move the person down the queue (src/support-queue.js). NULL while the wait counts from a
-- message instead.
ALTER TABLE tickets ADD COLUMN put_back_at TEXT;
-- Tickets put back already, with nothing from the person since.
UPDATE tickets SET put_back_at = updated_at
WHERE status = 'awaiting_support' AND NOT EXISTS (
  SELECT 1 FROM ticket_messages m WHERE m.ticket_id = tickets.id AND m.role = 'user' AND m.id > MAX(COALESCE((
    SELECT MAX(a.id) FROM ticket_messages a WHERE a.ticket_id = tickets.id AND a.role = 'admin'), 0), COALESCE(tickets.handled_to, 0))
);
