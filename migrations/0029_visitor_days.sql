-- The random secret that a Pacific day's visitor ids are made with (src/visitor.js). Ids are never
-- stored, and a day's row is deleted once the day is over.
CREATE TABLE IF NOT EXISTS visitor_days (
  day TEXT PRIMARY KEY,
  secret TEXT NOT NULL
);
