-- Release download totals as of each daily stats email, so the next one can show the change.
CREATE TABLE IF NOT EXISTS download_snapshots (
  day TEXT PRIMARY KEY,   -- the Pacific date the email reported on
  total INTEGER NOT NULL
);
