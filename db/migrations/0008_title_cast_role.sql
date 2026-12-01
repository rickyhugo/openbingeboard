-- Cast, director, and creator credits share one table. Existing rows are
-- actors: the default backfills them as cast. Directors and creators carry no
-- character and use billing -1 so a person who also acts keeps both credits
-- under the (title_id, person_id, billing) key.
ALTER TABLE title_cast ADD COLUMN role TEXT NOT NULL DEFAULT 'cast';
