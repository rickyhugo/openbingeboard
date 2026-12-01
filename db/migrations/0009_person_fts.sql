-- People from credits, so a search can name a director, actor, or creator.
-- One row per TMDB person id. Ingest refreshes the rows for a title's people
-- whenever it rewrites that title's credits, which keeps the index idempotent.
CREATE VIRTUAL TABLE person_fts USING fts5(
  person_id UNINDEXED,
  name,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- Credit search filters title_cast by person_id, and ingest deletes a title's
-- rows before reinserting them. The primary key starts with title_id, so
-- person_id needs its own index for both paths.
CREATE INDEX IF NOT EXISTS idx_title_cast_person ON title_cast (person_id);
