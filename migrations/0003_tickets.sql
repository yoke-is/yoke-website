-- Support tickets. token is the capability in the secret link (yoke.is/support/t/#<token>); reply emails
-- carry it, so it is stored as is. Retention (src/tickets.js, daily cron): diagnostics are cleared 90 days after resolved_at,
-- the whole ticket is deleted 1 year after it.
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'awaiting_support',  -- awaiting_support | awaiting_user | resolved
  source TEXT NOT NULL DEFAULT 'web',               -- web | app
  app_version TEXT,
  os TEXT,
  diagnostics TEXT,
  acked INTEGER NOT NULL DEFAULT 0,                 -- 1 when a confirmation email went to the submitter
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets (status, updated_at);
CREATE INDEX IF NOT EXISTS idx_tickets_email ON tickets (email, created_at);
CREATE INDEX IF NOT EXISTS idx_tickets_resolved ON tickets (resolved_at);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id INTEGER PRIMARY KEY,
  ticket_id INTEGER NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  role TEXT NOT NULL,                               -- user | admin
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages (ticket_id, id);
