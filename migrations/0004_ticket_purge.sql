-- One row: when the ticket retention purge last ran. Ticket requests claim it at most once a day
-- (src/tickets.js maybePurge), because the account has no workers.dev subdomain and so no cron.
CREATE TABLE IF NOT EXISTS ticket_purge (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  ran_at TEXT NOT NULL
);
INSERT OR IGNORE INTO ticket_purge (id, ran_at) VALUES (1, '1970-01-01T00:00:00.000Z');
