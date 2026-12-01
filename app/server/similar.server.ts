import { sql } from "drizzle-orm";
import { getDb } from "~/db/client.server";
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY } from "~/lib/ai/embedding";
import { cached } from "~/server/cache.server";
import { listOffers } from "~/server/extras.server";
import type { OfferRow, TitleRow } from "~/server/queries.server";
import {
  decodeSet,
  dot,
  loadTitleVectors,
} from "~/server/title-vectors.server";

// A detail page is a stable, low-traffic read. Ten minutes keeps the section
// warm across visits without serving yesterday's ranking after an ingest.
const SIMILAR_TTL = 10 * 60 * 1000;

// Cosine is compressed for document-to-document pairs (roughly 0.55-0.75 in
// this catalog), so the supporting signals need real weight to separate a
// same-genre neighbour from a hub title. Cosine stays the dominant term.
const GENRE_WEIGHT = 0.15;
const KIND_WEIGHT = 0.05;
const RATING_WEIGHT = 0.1;

// Four per primary genre keeps a list from collapsing into one cluster while
// leaving the best obvious neighbours in place. A title with a single genre
// (a sitcom, say) has no honest alternative, so it is not capped.
const GENRE_CAP = 4;

interface CandidateRow {
  id: string;
  kind: "movie" | "series";
  name: string;
  year: number | null;
  posterPath: string | null;
  popularity: number;
  tmdbVote: number | null;
  releaseDate: string | null;
  imdbScore: number | null;
  rtScore: number | null;
  comingSoon: number;
  genreIds: string | null;
}

interface Candidate {
  row: TitleRow;
  genres: Set<number>;
}

export interface SimilarTitles {
  titles: TitleRow[];
  offers: Record<string, OfferRow[]>;
}

const empty = { titles: [], offers: {} } satisfies SimilarTitles;

function jaccard(
  left: ReadonlySet<number>,
  right: ReadonlySet<number>,
): number {
  if (left.size === 0 || right.size === 0) return 0;

  let shared = 0;
  for (const id of left) {
    if (right.has(id)) shared += 1;
  }
  return shared / (left.size + right.size - shared);
}

function parseGenres(value: string | null): Set<number> {
  const genres = new Set<number>();
  for (const part of (value ?? "").split(",")) {
    if (part) genres.add(Number(part));
  }
  return genres;
}

// The broadest shared genre is the best proxy for a title's lead genre: every
// crime drama is a drama, so capping on "crime" would miss the cluster. A
// candidate with nothing in common falls back to its own broadest genre,
// which keeps the cap meaningful for cross-kind fill.
function primaryGenre(
  genres: ReadonlySet<number>,
  anchorGenres: ReadonlySet<number>,
  frequency: ReadonlyMap<number, number>,
): number {
  let primary = 0;
  let best = -1;
  for (const id of genres) {
    if (!anchorGenres.has(id)) continue;
    const count = frequency.get(id) ?? 0;
    if (count > best || (count === best && id < primary)) {
      best = count;
      primary = id;
    }
  }
  if (best >= 0) return primary;

  for (const id of genres) {
    const count = frequency.get(id) ?? 0;
    if (count > best || (count === best && id < primary)) {
      best = count;
      primary = id;
    }
  }
  return primary;
}

const listCandidates = async (
  region: string,
  titleId: string,
): Promise<CandidateRow[]> =>
  getDb().all<CandidateRow>(sql`
    SELECT
      t.id AS id,
      t.kind AS kind,
      t.name AS name,
      t.year AS year,
      t.poster_path AS posterPath,
      t.popularity AS popularity,
      t.tmdb_vote AS tmdbVote,
      t.release_date AS releaseDate,
      imdb.score AS imdbScore,
      rt.score AS rtScore,
      coalesce(
        t.release_date > date('now') AND t.release_type = 4,
        0
      ) AS comingSoon,
      group_concat(tg.genre_id) AS genreIds
    FROM title t
    LEFT JOIN rating imdb
      ON imdb.title_id = t.id AND imdb.source = 'imdb'
    LEFT JOIN rating rt
      ON rt.title_id = t.id AND rt.source = 'rt'
    LEFT JOIN title_genre tg ON tg.title_id = t.id
    WHERE EXISTS (
      SELECT 1 FROM offer o
      WHERE o.title_id = t.id AND o.region = ${region}
    ) OR t.id = ${titleId}
    GROUP BY t.id
  `);

const computeSimilarTitles = async (
  region: string,
  titleId: string,
  limit: number,
): Promise<SimilarTitles> => {
  const [set, rows] = await Promise.all([
    loadTitleVectors(),
    listCandidates(region, titleId),
  ]);
  if (set.ids.length === 0) return empty;

  const positions = new Map(set.ids.map((id, index) => [id, index]));
  const anchorPosition = positions.get(titleId);
  const candidates: Candidate[] = rows.map((row) => ({
    row,
    genres: parseGenres(row.genreIds),
  }));
  const anchor = candidates.find((candidate) => candidate.row.id === titleId);
  if (anchorPosition === undefined || !anchor) return empty;

  const data = decodeSet(set);
  if (!data) return empty;

  const dim = EMBEDDING_MODEL.dim;
  const anchorOffset = anchorPosition * dim;
  const anchorGenres = anchor.genres;
  const anchorKind = anchor.row.kind;

  // Frequencies come from the available catalog itself, which is the pool the
  // cap is diversifying. No second query and no stale hard-coded table.
  const frequency = new Map<number, number>();
  for (const candidate of candidates) {
    for (const id of candidate.genres) {
      frequency.set(id, (frequency.get(id) ?? 0) + 1);
    }
  }

  const scored: (Candidate & { score: number; sameKind: boolean })[] = [];
  for (const candidate of candidates) {
    if (candidate.row.id === titleId) continue;
    // The query already requires a regional offer, so this also drops a
    // coming-soon title that has none.
    const position = positions.get(candidate.row.id);
    if (position === undefined) continue;

    const cosine = dot(data, anchorOffset, data, position * dim, dim);
    const sameKind = candidate.row.kind === anchorKind;
    const score =
      cosine +
      GENRE_WEIGHT * jaccard(anchorGenres, candidate.genres) +
      (sameKind ? KIND_WEIGHT : 0) +
      RATING_WEIGHT * ((candidate.row.imdbScore ?? 0) / 10);

    scored.push({ ...candidate, score, sameKind });
  }

  scored.sort((left, right) => right.score - left.score);

  const cap = anchorGenres.size <= 1 ? limit : GENRE_CAP;
  const used = new Map<number, number>();
  const picks: Candidate[] = [];

  // Same kind first, then the other kind only for slots still open. Inside
  // each pass the genre cap spreads the picks across titles' lead genres.
  for (const sameKind of [true, false]) {
    for (const candidate of scored) {
      if (picks.length >= limit) break;
      if (candidate.sameKind !== sameKind) continue;

      const primary = primaryGenre(candidate.genres, anchorGenres, frequency);
      const count = used.get(primary) ?? 0;
      if (count >= cap) continue;

      used.set(primary, count + 1);
      picks.push(candidate);
    }
  }

  const ids = picks.map((candidate) => candidate.row.id);
  const offerRows = await listOffers(region, ids);
  const offers: Record<string, OfferRow[]> = {};
  for (const offer of offerRows) (offers[offer.titleId] ??= []).push(offer);

  return { titles: picks.map((candidate) => candidate.row), offers };
};

export const getSimilarTitles = (
  region: string,
  titleId: string,
  limit = 6,
): Promise<SimilarTitles> =>
  cached(
    "similar:v3:" +
      EMBEDDING_MODEL_KEY +
      ":" +
      region +
      ":" +
      titleId +
      ":" +
      limit,
    SIMILAR_TTL,
    () => computeSimilarTitles(region, titleId, limit),
  );
