-- The newest message of a ticket when support last took it out of awaiting_support by changing its status
-- (src/tickets.js setStatus): those up to it no longer wait for a reply, so the queue counts a later wait
-- from the first message after it (src/support-queue.js). NULL until that happens.
ALTER TABLE tickets ADD COLUMN handled_to INTEGER;
