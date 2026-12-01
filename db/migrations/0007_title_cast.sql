-- Cast credits for a detail page, capped at the top 15 by TMDB order.
-- TMDB can credit one person twice on a title (two roles), so billing joins
-- the primary key; (title_id, person_id) alone would drop a real credit.
CREATE TABLE title_cast (
  title_id TEXT NOT NULL REFERENCES title(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  character TEXT,
  billing INTEGER NOT NULL,
  PRIMARY KEY (title_id, person_id, billing)
);

CREATE INDEX IF NOT EXISTS idx_title_cast_billing
  ON title_cast (title_id, billing);
