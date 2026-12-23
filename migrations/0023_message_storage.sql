-- One row: the bytes all messages to the customer success group take, which src/support-dm.js checks before it
-- stores another from a person. Triggers keep it, so every insert, delete, purge and removed member counts, and
-- a check reads one row. Each message counts its text plus 2304, as tickets do: a long row can leave most
-- of a page empty, and this covers it.
-- A message's text is never changed after it is written.
CREATE TABLE IF NOT EXISTS message_storage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bytes INTEGER NOT NULL
);

CREATE TRIGGER IF NOT EXISTS message_storage_added AFTER INSERT ON cs_messages BEGIN
  UPDATE message_storage SET bytes = bytes + 2304 + octet_length(NEW.body);
END;
CREATE TRIGGER IF NOT EXISTS message_storage_removed AFTER DELETE ON cs_messages BEGIN
  UPDATE message_storage SET bytes = bytes - 2304 - octet_length(OLD.body);
END;

-- Last, so the count takes in everything stored before the triggers existed.
INSERT OR IGNORE INTO message_storage (id, bytes)
  SELECT 1, count(*) * 2304 + coalesce(sum(octet_length(body)), 0) FROM cs_messages;
