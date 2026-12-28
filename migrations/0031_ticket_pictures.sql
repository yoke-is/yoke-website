-- The picture a ticket from the app came with (src/tickets.js createTicket), as a data URL: one a ticket at
-- most, kept apart so that reading a ticket never reads it. size comes before data, so adding sizes up reads
-- no picture. It goes with its ticket, however that is deleted.
CREATE TABLE IF NOT EXISTS ticket_pictures (
  ticket_id INTEGER PRIMARY KEY,
  size INTEGER NOT NULL,
  data TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS ticket_pictures_ticket_removed AFTER DELETE ON tickets BEGIN
  DELETE FROM ticket_pictures WHERE ticket_id = OLD.id;
END;
