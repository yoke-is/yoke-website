-- One row: the bytes all tickets and their messages take, which src/tickets.js checks before it stores
-- another. Triggers keep it, so every insert, delete and purge counts, and a check reads one row. Each row
-- counts its long text plus an allowance for its short fields, its indexes and the space a page leaves free.
-- A deleted ticket keeps a bare row, so its number is never given out again (src/tickets.js eraseTicket),
-- and counts 512. It is written as a new row: a status changed to 'deleted' in place would not be recounted.
CREATE TABLE IF NOT EXISTS ticket_storage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bytes INTEGER NOT NULL
);

CREATE TRIGGER IF NOT EXISTS ticket_storage_ticket_added AFTER INSERT ON tickets BEGIN
  UPDATE ticket_storage SET bytes = bytes + CASE NEW.status WHEN 'deleted' THEN 512 ELSE 8192 END + coalesce(octet_length(NEW.diagnostics), 0);
END;
CREATE TRIGGER IF NOT EXISTS ticket_storage_ticket_removed AFTER DELETE ON tickets BEGIN
  UPDATE ticket_storage SET bytes = bytes - CASE OLD.status WHEN 'deleted' THEN 512 ELSE 8192 END - coalesce(octet_length(OLD.diagnostics), 0);
END;
CREATE TRIGGER IF NOT EXISTS ticket_storage_diagnostics_changed AFTER UPDATE OF diagnostics ON tickets BEGIN
  UPDATE ticket_storage SET bytes = bytes + coalesce(octet_length(NEW.diagnostics), 0) - coalesce(octet_length(OLD.diagnostics), 0);
END;
CREATE TRIGGER IF NOT EXISTS ticket_storage_message_added AFTER INSERT ON ticket_messages BEGIN
  UPDATE ticket_storage SET bytes = bytes + 2304 + octet_length(NEW.body);
END;
CREATE TRIGGER IF NOT EXISTS ticket_storage_message_removed AFTER DELETE ON ticket_messages BEGIN
  UPDATE ticket_storage SET bytes = bytes - 2304 - octet_length(OLD.body);
END;

-- Last, so the count takes in everything stored before the triggers existed.
INSERT OR IGNORE INTO ticket_storage (id, bytes) SELECT 1,
  (SELECT coalesce(sum(CASE status WHEN 'deleted' THEN 512 ELSE 8192 END + coalesce(octet_length(diagnostics), 0)), 0) FROM tickets) +
  (SELECT count(*) * 2304 + coalesce(sum(octet_length(body)), 0) FROM ticket_messages);
