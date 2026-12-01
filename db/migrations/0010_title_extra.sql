-- Curated TMDB extras for future enrichment. One compact JSON document per
-- title; the raw API payload is not stored. The UI does not read this yet.
CREATE TABLE title_extra (
  title_id TEXT PRIMARY KEY REFERENCES title(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
