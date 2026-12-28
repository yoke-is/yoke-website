-- Which of a ticket's messages support has dealt with by changing its status without a reply
-- (src/tickets.js setStatus), so the queue counts a later wait from the first message after them
-- (src/support-queue.js). handled_to is the newest such message, NULL when there is none. handled_before is
-- what handled_to was when the ticket last left awaiting_support, for when it is put back.
ALTER TABLE tickets ADD COLUMN handled_to INTEGER;
ALTER TABLE tickets ADD COLUMN handled_before INTEGER;
-- Tickets already resolved, or waiting on the person, were dealt with as they stand.
UPDATE tickets SET handled_to = (SELECT MAX(id) FROM ticket_messages WHERE ticket_id = tickets.id)
WHERE status <> 'awaiting_support';
