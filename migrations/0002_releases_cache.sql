-- One stored copy of the yoke-is/yoke releases for /changelog, refreshed by the Worker's cron.
CREATE TABLE IF NOT EXISTS releases_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
