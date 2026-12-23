-- When a ticket's secret link was last replaced (src/tickets.js replaceLink), NULL if never. Each replacement
-- mails the ticket's address, so the ones in the last day are counted to cap that mail.
ALTER TABLE tickets ADD COLUMN link_replaced_at TEXT;
