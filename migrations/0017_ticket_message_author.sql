-- Which customer success member wrote a support reply (src/support-queue.js): their cs_members handle.
-- NULL for the submitter's messages and for replies sent through the ADMIN_TOKEN API.
ALTER TABLE ticket_messages ADD COLUMN author TEXT;
