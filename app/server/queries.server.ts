import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb } from "~/db/client.server";
import {
  genre,
  offer,
  provider,
  rating,
  title,
  titleCast,
  titleGenre,
} from "~/db/schema";
import { PAGE_SIZE, type Filters } from "~/lib/filters";
import { cached } from "~/server/cache.server";

export interface OfferRow {
  titleId: string;
  providerId: number;
  providerName: string;
  monetization: "flatrate" | "rent" | "buy" | "ads" | "free";
  link: string | null;
}

export interface TitleRow {
  id: string;
  kind: "movie" | "series";
  name: string;
  year: number | null;
  posterPath: string | null;
  popularity: number;
  tmdbVote: number | null;
  imdbScore: number | null;
  rtScore: number | null;
  releaseDate: string | null;
  comingSoon: number;
}

export interface TitleCastRow {
  personId: number;
  name: string;
  character: string | null;
  billing: number;
}

// A movie director or series creator: no character and no billing order.
export interface TitleCreditRow {
  personId: number;
  name: string;
}

export interface RatingRow {
  source: "imdb" | "rt" | "metacritic" | "tmdb";
  score: number;
  scale: number;
  votes: number | null;
  url: string | null;
}

export interface TitleDetail extends TitleRow {
  imdbId: string | null;
  originalName: string | null;
  overview: string | null;
  runtime: number | null;
  genres: readonly string[];
  cast: readonly TitleCastRow[];
  directors: readonly TitleCreditRow[];
  ratings: readonly RatingRow[];
  offers: readonly OfferRow[];
}

export interface ProviderRow {
  id: number;
  name: string;
  logoPath: string | null;
}

export interface TitlePage {
  titles: readonly TitleRow[];
  offers: Record<string, OfferRow[]>;
  total: number;
  pageCount: number;
  // When the query names a person, this is their display name so the client
  // can show it and skip the meaning-based re-rank.
  personName: string | null;
  // Effective cumulative depth. A classic ?page=N URL loads one page but
  // reports N so the footer can continue from that page.
  loaded: number;
}

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "in",
  "on",
  "for",
  "with",
  "to",
  "watch",
  "film",
  "films",
  "movie",
  "movies",
  "series",
  "show",
  "shows",
  "tv",
  "title",
  "titles",
  "something",
  "like",
]);

const ftsQuery = (input: string) =>
  input
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => `"${token.replace(/"/g, "")}"*`)
    .join(" ");

// A lexical prompt should score titles that match only some of its words.
// FTS5 ANDs every term, which drops a title as soon as one prompt word is
// absent ("kingpin" for Breaking Bad); OR keeps those partial matches and lets
// bm25 weight the rare terms. Reuse the catalog stop words so both lexical
// paths agree on which words carry meaning.
const ftsAnyQuery = (input: string) => {
  const tokens = new Set(
    input
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(/\s+/)
      .filter((token) => token.length > 1 && !STOP_WORDS.has(token)),
  );

  return [...tokens].map((token) => `"${token}"*`).join(" OR ");
};

// A query can match several people ("lee" hits Lee Pace and Spike Lee), so
// the credit filter allows a set. The cap also keeps the D1 parameter count
// well under its 100 limit next to the other filters.
const PERSON_RESULT_LIMIT = 40;

// Resolve a search query against the people index. A full-name phrase wins
// first ("spike lee"); otherwise every word is a prefix ("spike l", and
// "lee spike" because AND ignores order). A one-word query must match a name
// token exactly: making it a prefix would turn "heat" into every Heather in
// the credits. Empty means the query is not a person and search keeps using
// the title index.
const resolvePersonIds = async (
  input: string,
): Promise<{ id: number; name: string }[]> => {
  const tokens = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];

  return cached(
    "people:v1:" + tokens.join(" "),
    5 * 60_000,
    async (): Promise<{ id: number; name: string }[]> => {
      const db = getDb();
      // person_fts is a virtual table Drizzle cannot model, so it stays raw.
      // The join keeps a stale name (credits changed since the last write) from
      // claiming the query: without a live credit it falls back to title text.
      const match = async (query: string) =>
        db.all<{ personId: number; name: string }>(sql`
        SELECT DISTINCT person_fts.person_id AS personId, person_fts.name AS name
        FROM person_fts
        JOIN title_cast ON title_cast.person_id = person_fts.person_id
        WHERE person_fts MATCH ${query}
        LIMIT ${PERSON_RESULT_LIMIT}
      `);

      const phrase = tokens.map((token) => '"' + token + '"').join(" ");
      const exact = await match(phrase);
      if (exact.length > 0 || tokens.length === 1) {
        return exact.map((row) => ({ id: row.personId, name: row.name }));
      }

      const prefix = tokens.map((token) => '"' + token + '"*').join(" AND ");
      const partial = await match(prefix);
      return partial.map((row) => ({ id: row.personId, name: row.name }));
    },
  );
};

const imdb = alias(rating, "imdb");
const rt = alias(rating, "rt");

const titleFields = {
  id: title.id,
  kind: title.kind,
  name: title.name,
  year: title.year,
  posterPath: title.posterPath,
  popularity: title.popularity,
  tmdbVote: title.tmdbVote,
  imdbScore: imdb.score,
  rtScore: rt.score,
  releaseDate: title.releaseDate,
  comingSoon: sql<number>`coalesce(${title.releaseDate} > date('now') and ${title.releaseType} = 4, 0)`,
};

const offerFields = {
  titleId: offer.titleId,
  providerId: offer.providerId,
  providerName: provider.name,
  monetization: offer.monetization,
  link: offer.link,
};

// 90 leaves room for the region and other bound values under D1's limit.
const OFFER_ID_CHUNK = 90;

const offerOrder = sql`case ${offer.monetization}
  when 'flatrate' then 0 when 'free' then 1 when 'ads' then 2
  when 'rent' then 3 else 4 end, ${provider.displayPriority}`;

export interface ReferenceTitle {
  id: string;
  name: string;
  year: number | null;
  kind: "movie" | "series";
}

// Resolve the title a prompt compares against. An exact name wins; otherwise
// fall back to the full-text index.
export const findTitleByPhrase = async (
  phrase: string,
): Promise<ReferenceTitle | null> => {
  const trimmed = phrase.trim();
  if (!trimmed) return null;

  const db = getDb();
  const exact = await db
    .select({
      id: title.id,
      name: title.name,
      year: title.year,
      kind: title.kind,
    })
    .from(title)
    .where(
      or(
        sql`lower(${title.name}) = lower(${trimmed})`,
        sql`lower(${title.originalName}) = lower(${trimmed})`,
      ),
    )
    .orderBy(desc(title.popularity))
    .limit(1);
  if (exact.length > 0) return exact[0];

  const searchable = trimmed.replace(/[^\p{L}\p{N}\s]/gu, " ").trim();
  const fts = ftsQuery(searchable);
  if (!fts) return null;

  // title_fts is a virtual table Drizzle cannot model, so it stays raw.
  const matches = await db.all<ReferenceTitle>(sql`
    SELECT t.id, t.name, t.year, t.kind
    FROM title_fts
    JOIN title t ON t.id = title_fts.title_id
    WHERE title_fts MATCH ${fts}
    ORDER BY bm25(title_fts)
    LIMIT 1
  `);

  return matches[0] ?? null;
};

// Lexical scores for semantic search. bm25 returns a negative rank where
// lower is better; flip it so a larger score is a stronger match. Missing
// titles are absent from the map, which callers treat as zero.
export const listLexicalScores = async (
  input: string,
): Promise<Map<string, number>> => {
  const match = ftsAnyQuery(input);
  if (!match) return new Map();

  const rows = await getDb().all<{ titleId: string; score: number }>(sql`
    SELECT title_id AS titleId, -bm25(title_fts) AS score
    FROM title_fts
    WHERE title_fts MATCH ${match}
  `);

  return new Map(rows.map((row) => [row.titleId, row.score]));
};

export const listTitles = async (
  region: string,
  filters: Filters,
): Promise<TitlePage> => {
  const db = getDb();
  const conditions: SQL[] = [];
  let personName: string | null = null;

  if (filters.comingSoon) {
    // Coming soon has no regional offers yet, so availability filters do not
    // apply. Digital release only; theatrical dates are not ingested.
    conditions.push(
      eq(title.kind, "movie"),
      eq(title.releaseType, 4),
      sql`${title.releaseDate} > date('now')`,
      sql`not exists (select 1 from offer where offer.title_id = ${title.id} and offer.region = ${region})`,
    );
  } else {
    const offerConditions: SQL[] = [
      eq(offer.titleId, title.id),
      eq(offer.region, region),
    ];
    if (filters.providers.length > 0) {
      offerConditions.push(inArray(offer.providerId, filters.providers));
    }
    if (filters.monetization !== "all") {
      offerConditions.push(eq(offer.monetization, filters.monetization));
    }

    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(offer)
          .where(and(...offerConditions)),
      ),
    );
  }

  if (filters.q) {
    // A query token that names a genre filters by that genre instead of
    // flooding the text index with it ("action", "comedy", ...).
    const tokens = filters.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const genres = await db
      .select({ id: genre.id, name: genre.name })
      .from(genre);
    const matched = genres.filter((item) =>
      tokens.includes(item.name.toLowerCase()),
    );

    if (matched.length > 0) {
      conditions.push(
        inArray(
          title.id,
          db
            .select({ titleId: titleGenre.titleId })
            .from(titleGenre)
            .where(
              inArray(
                titleGenre.genreId,
                matched.map((item) => item.id),
              ),
            ),
        ),
      );
    }

    const noise = new Set([
      ...matched.map((item) => item.name.toLowerCase()),
      ...STOP_WORDS,
    ]);
    const searchTokens = tokens.filter((token) => !noise.has(token));

    if (searchTokens.length > 0) {
      // Genre words were consumed above, so a word that is both a genre and
      // a name stays a genre ("action"). The remaining words can still name
      // people, and a hit replaces the text match: "spike lee" returns his
      // credits rather than titles whose overview mentions him.
      const people = await resolvePersonIds(searchTokens.join(" "));
      personName = people[0]?.name ?? null;

      if (people.length > 0) {
        conditions.push(
          inArray(
            title.id,
            db
              .select({ titleId: titleCast.titleId })
              .from(titleCast)
              .where(
                inArray(
                  titleCast.personId,
                  people.map((person) => person.id),
                ),
              ),
          ),
        );
      } else {
        conditions.push(
          sql`${title.id} in (
            select title_id from title_fts
            where title_fts match ${ftsQuery(searchTokens.join(" "))}
          )`,
        );
      }
    }
  }

  if (filters.kind !== "all") {
    conditions.push(eq(title.kind, filters.kind));
  }

  if (filters.genre !== null) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(titleGenre)
          .where(
            and(
              eq(titleGenre.titleId, title.id),
              eq(titleGenre.genreId, filters.genre),
            ),
          ),
      ),
    );
  }

  if (filters.year.from !== null) {
    conditions.push(sql`${title.year} >= ${filters.year.from}`);
  }

  if (filters.year.to !== null) {
    conditions.push(sql`${title.year} <= ${filters.year.to}`);
  }

  if (filters.minRating > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(rating)
          .where(
            and(
              eq(rating.titleId, title.id),
              eq(rating.source, "imdb"),
              sql`${rating.score} >= ${filters.minRating}`,
            ),
          ),
      ),
    );
  }

  if (filters.maxRating !== null) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(rating)
          .where(
            and(
              eq(rating.titleId, title.id),
              eq(rating.source, "imdb"),
              sql`${rating.score} <= ${filters.maxRating}`,
            ),
          ),
      ),
    );
  }

  const where = and(...conditions);
  const loaded = filters.loaded ?? 1;
  const cumulative = loaded > 1;
  const offset = cumulative ? 0 : (filters.page - 1) * PAGE_SIZE;
  const limit = cumulative ? PAGE_SIZE * loaded : PAGE_SIZE;
  // desc(title.id) breaks ties so offset pages stay stable across requests.
  const orderBy: SQL[] = filters.comingSoon
    ? [sql`${title.releaseDate} asc`, desc(title.popularity), desc(title.id)]
    : {
        rating: [
          sql`coalesce(${imdb.score}, 0) desc`,
          desc(title.popularity),
          desc(title.id),
        ],
        year: [desc(title.year), desc(title.popularity), desc(title.id)],
        popularity: [desc(title.popularity), desc(title.id)],
        title: [sql`${title.name} collate nocase asc`, desc(title.id)],
      }[filters.sort];

  const titles = await db
    .select(titleFields)
    .from(title)
    .leftJoin(imdb, and(eq(imdb.titleId, title.id), eq(imdb.source, "imdb")))
    .leftJoin(rt, and(eq(rt.titleId, title.id), eq(rt.source, "rt")))
    .where(where)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

  const counted = await db.select({ total: count() }).from(title).where(where);

  const total = Number(counted[0]?.total ?? 0);
  const offers: Record<string, OfferRow[]> = {};

  if (titles.length > 0) {
    // D1 caps a query at 100 bound parameters, so a cumulative page asks for
    // offers in chunks. Each title's offers stay in one chunk, which keeps
    // their order.
    const ids = titles.map((row) => row.id);
    const batches = await Promise.all(
      Array.from(
        { length: Math.ceil(ids.length / OFFER_ID_CHUNK) },
        (_, index) =>
          db
            .select(offerFields)
            .from(offer)
            .innerJoin(provider, eq(provider.id, offer.providerId))
            .where(
              and(
                eq(offer.region, region),
                inArray(
                  offer.titleId,
                  ids.slice(
                    index * OFFER_ID_CHUNK,
                    (index + 1) * OFFER_ID_CHUNK,
                  ),
                ),
              ),
            )
            .orderBy(offerOrder),
      ),
    );

    for (const row of batches.flat()) (offers[row.titleId] ??= []).push(row);
  }

  return {
    titles,
    offers,
    total,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    loaded: filters.loaded ?? filters.page,
    personName,
  } satisfies TitlePage;
};

export const listProviders = async (region: string): Promise<ProviderRow[]> => {
  const db = getDb();

  return db
    .select({
      id: provider.id,
      name: provider.name,
      logoPath: provider.logoPath,
    })
    .from(provider)
    .where(
      exists(
        db
          .select({ one: sql`1` })
          .from(offer)
          .where(
            and(eq(offer.providerId, provider.id), eq(offer.region, region)),
          ),
      ),
    )
    .orderBy(sql`${provider.name} collate nocase`);
};

export const getTitle = async (
  region: string,
  id: string,
): Promise<TitleDetail | null> => {
  const db = getDb();

  const rows = await db
    .select({
      ...titleFields,
      imdbId: title.imdbId,
      originalName: title.originalName,
      overview: title.overview,
      runtime: title.runtime,
    })
    .from(title)
    .leftJoin(imdb, and(eq(imdb.titleId, title.id), eq(imdb.source, "imdb")))
    .leftJoin(rt, and(eq(rt.titleId, title.id), eq(rt.source, "rt")))
    .where(eq(title.id, id))
    .limit(1);

  const found = rows[0];
  if (!found) return null;

  const ratings = await db
    .select({
      source: rating.source,
      score: rating.score,
      scale: rating.scale,
      votes: rating.votes,
      url: rating.url,
    })
    .from(rating)
    .where(eq(rating.titleId, id))
    .orderBy(
      sql`case ${rating.source}
        when 'imdb' then 0
        when 'rt' then 1
        when 'metacritic' then 2
        else 3
      end`,
    );

  const genres = await db
    .select({ name: genre.name })
    .from(titleGenre)
    .innerJoin(genre, eq(genre.id, titleGenre.genreId))
    .where(eq(titleGenre.titleId, id))
    .orderBy(asc(genre.name));

  const cast = await db
    .select({
      personId: titleCast.personId,
      name: titleCast.name,
      character: titleCast.character,
      billing: titleCast.billing,
    })
    .from(titleCast)
    .where(and(eq(titleCast.titleId, id), eq(titleCast.role, "cast")))
    .orderBy(asc(titleCast.billing));

  const directors = await db
    .select({ personId: titleCast.personId, name: titleCast.name })
    .from(titleCast)
    .where(and(eq(titleCast.titleId, id), ne(titleCast.role, "cast")))
    .orderBy(sql`${titleCast.name} collate nocase`, asc(titleCast.personId));

  const offers = await db
    .select(offerFields)
    .from(offer)
    .innerJoin(provider, eq(provider.id, offer.providerId))
    .where(and(eq(offer.region, region), eq(offer.titleId, id)))
    .orderBy(offerOrder);

  return {
    ...found,
    genres: genres.map((item) => item.name),
    cast,
    directors,
    ratings,
    offers,
  } satisfies TitleDetail;
};
