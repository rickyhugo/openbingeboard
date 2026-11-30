-- Coming-soon titles are ingested before they have any offer rows, so the
-- regional digital release date lives on the title. release_type mirrors the
-- TMDB release type (4 = digital) so a cinema pass can land later without a
-- second column. Both stay nullable for titles with no regional date.
ALTER TABLE title ADD COLUMN release_date TEXT;
ALTER TABLE title ADD COLUMN release_type INTEGER;

CREATE INDEX IF NOT EXISTS idx_title_release_date ON title (release_date);
