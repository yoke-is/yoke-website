-- What a ticket is (src/tickets.js createTicket): 'bug' for one filed as a bug from the app, NULL for a
-- question or anything else.
ALTER TABLE tickets ADD COLUMN type TEXT;
