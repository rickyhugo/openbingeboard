-- Missing-title requests. A search miss becomes a row here; the daily
-- consumer resolves it and imports the title through the targeted import path.
CREATE TABLE title_request (
  id TEXT PRIMARY KEY,
  request_key TEXT NOT NULL UNIQUE,
  query TEXT NOT NULL,
  imdb_id TEXT,
  tmdb_id INTEGER,
  kind TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','imported','needs_review','failed','skipped')),
  title_id TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_title_request_status ON title_request (status, created_at);
