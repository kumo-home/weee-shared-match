CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('pending', 'active', 'rejected')),
  submitted_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shares_catalog ON shares (state, id, expires_at);
CREATE INDEX IF NOT EXISTS shares_pending ON shares (state, submitted_at);

CREATE TABLE IF NOT EXISTS share_products (
  share_id TEXT NOT NULL REFERENCES shares(id) ON DELETE CASCADE,
  name_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  PRIMARY KEY (share_id, name_key)
);
