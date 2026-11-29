CREATE TABLE IF NOT EXISTS ingestion_state (
  source TEXT PRIMARY KEY,
  last_post_number INTEGER NOT NULL,
  checked_at INTEGER NOT NULL
);
