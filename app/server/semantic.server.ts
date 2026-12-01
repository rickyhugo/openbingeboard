import { and, asc, eq, exists, inArray, sql, type SQL } from "drizzle-orm";
import { getDb } from "~/db/client.server";
import { offer, rating, title, titleEmbedding, titleGenre } from "~/db/schema";
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY } from "~/lib/ai/embedding";
import { cached } from "~/server/cache.server";
import { getTitlesWithOffers } from "~/server/extras.server";
import {
  findTitleByPhrase,
  listLexicalScores,
  type ReferenceTitle,
} from "~/server/queries.server";
import { semanticSearchCacheKey } from "~/server/semantic-cache.server";

const VECTOR_CACHE_TTL = 10 * 60 * 1000;
// A search is a pure function of its vector and filters, and the catalog only
// changes on ingest. A short TTL keeps repeated prompts instant without
// serving a stale ranking for long after the next ingest lands.
const SEARCH_CACHE_TTL = 90 * 1000;
// The reference is a gate, not a blend: keep the closest titles, then let the
// full prompt order them.
const REFERENCE_POOL = 20;
// Lexical evidence is a nudge, not a second ranking. Scale it by how clearly
// the best lexical match beats the runner-up, so a diffuse match ("cold war")
// cannot outvote the semantic list while a decisive one ("chemistry teacher
// becomes a drug kingpin") can. A title with no lexical match scores zero.
const LEXICAL_WEIGHT = 0.3;

interface VectorSet {
  ids: string[];
  vectors: string[];
}

interface SemanticOptions {
  kind?: "movie" | "series";
  limit?: number;
  minRating?: number;
  maxRating?: number | null;
  yearFrom?: number;
  yearTo?: number;
  genre?: number;
  monetization?: "flatrate" | "rent" | "buy" | "ads" | "free";
  reference?: string | null;
  query?: string | null;
}

const listVectors = async (): Promise<VectorSet> => {
  const rows = await getDb()
    .select({ id: titleEmbedding.titleId, vector: titleEmbedding.vector })
    .from(titleEmbedding)
    .where(
      and(
        eq(titleEmbedding.model, EMBEDDING_MODEL_KEY),
        eq(titleEmbedding.dim, EMBEDDING_MODEL.dim),
      ),
    )
    .orderBy(asc(titleEmbedding.titleId));

  return {
    ids: rows.map((row) => row.id),
    vectors: rows.map((row) => row.vector),
  } satisfies VectorSet;
};

function decodeVector(value: string): Float32Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Float32Array(bytes.buffer);
}

function normalize(vector: readonly number[]): Float32Array | null {
  if (vector.length !== EMBEDDING_MODEL.dim) return null;

  const normalized = new Float32Array(vector);
  let norm = 0;
  for (const value of normalized) {
    if (!Number.isFinite(value)) return null;
    norm += value * value;
  }
  if (norm === 0) return null;

  const scale = 1 / Math.sqrt(norm);
  for (let index = 0; index < normalized.length; index += 1) {
    normalized[index] *= scale;
  }
  return normalized;
}

// The cached set holds ~2 MB of base64 vectors. Decode it once per isolate
// instead of on every search.
const decodedSets = new WeakMap<VectorSet, Float32Array | null>();

function decodeSet(set: VectorSet): Float32Array | null {
  const memo = decodedSets.get(set);
  if (memo !== undefined) return memo;

  const dim = EMBEDDING_MODEL.dim;
  const data = new Float32Array(set.ids.length * dim);

  for (let index = 0; index < set.ids.length; index += 1) {
    const vector = decodeVector(set.vectors[index]);
    if (vector.length !== dim) {
      decodedSets.set(set, null);
      return null;
    }
    data.set(vector, index * dim);
  }

  decodedSets.set(set, data);
  return data;
}

function dot(
  left: Float32Array,
  leftOffset: number,
  right: Float32Array,
  rightOffset: number,
  length: number,
): number {
  let score = 0;
  for (let index = 0; index < length; index += 1) {
    score += left[leftOffset + index] * right[rightOffset + index];
  }
  return score;
}

const empty = { titles: [], offers: {}, reference: null };

export const searchSemanticTitles = async (
  region: string,
  services: readonly number[],
  queryVector: readonly number[],
  options: SemanticOptions = {},
) => {
  const query = normalize(queryVector);
  if (!query) return empty;

  const minRating = options.minRating ?? 0;
  const maxRating = options.maxRating ?? null;
  const key = semanticSearchCacheKey(query, {
    region,
    services,
    kind: options.kind ?? null,
    minRating,
    maxRating,
    yearFrom: options.yearFrom ?? null,
    yearTo: options.yearTo ?? null,
    genre: options.genre ?? null,
    monetization: options.monetization ?? null,
    reference: options.reference?.trim().toLowerCase() || null,
    query: options.query?.trim().toLowerCase() || null,
    limit: options.limit ?? 18,
    model: EMBEDDING_MODEL_KEY,
    dim: EMBEDDING_MODEL.dim,
  });

  return cached(key, SEARCH_CACHE_TTL, () =>
    runSemanticSearch(region, services, query, options, minRating, maxRating),
  );
};

const runSemanticSearch = async (
  region: string,
  services: readonly number[],
  query: Float32Array,
  options: SemanticOptions,
  minRating: number,
  maxRating: number | null,
) => {
  const set = await cached<VectorSet>(
    "semantic-vectors:v1:" + EMBEDDING_MODEL_KEY,
    VECTOR_CACHE_TTL,
    () => listVectors(),
  );
  if (set.ids.length === 0) return empty;

  const data = decodeSet(set);
  if (!data) return empty;

  // "Similar to Breaking Bad" first narrows the candidate pool to titles
  // close to that reference, then the full prompt orders the pool.
  const resolved = options.reference
    ? await findTitleByPhrase(options.reference)
    : null;
  const referencePosition = resolved ? set.ids.indexOf(resolved.id) : -1;
  const reference: ReferenceTitle | null =
    resolved && referencePosition >= 0 ? resolved : null;
  const referenceOffset =
    reference === null ? null : referencePosition * EMBEDDING_MODEL.dim;

  const db = getDb();
  const conditions: SQL[] = [eq(offer.region, region)];

  if (options.kind) {
    conditions.push(eq(title.kind, options.kind));
  }
  if (options.yearFrom !== undefined) {
    conditions.push(sql`${title.year} >= ${options.yearFrom}`);
  }
  if (options.yearTo !== undefined) {
    conditions.push(sql`${title.year} <= ${options.yearTo}`);
  }
  if (options.genre !== undefined) {
    conditions.push(
      inArray(
        title.id,
        db
          .select({ titleId: titleGenre.titleId })
          .from(titleGenre)
          .where(eq(titleGenre.genreId, options.genre)),
      ),
    );
  }
  if (options.monetization) {
    conditions.push(eq(offer.monetization, options.monetization));
  }
  if (minRating > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(rating)
          .where(
            and(
              eq(rating.titleId, title.id),
              eq(rating.source, "imdb"),
              sql`${rating.score} >= ${minRating}`,
            ),
          ),
      ),
    );
  }
  if (maxRating !== null) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(rating)
          .where(
            and(
              eq(rating.titleId, title.id),
              eq(rating.source, "imdb"),
              sql`${rating.score} <= ${maxRating}`,
            ),
          ),
      ),
    );
  }
  if (services.length > 0) {
    conditions.push(inArray(offer.providerId, [...services]));
  }

  const eligible = await db
    .selectDistinct({ id: offer.titleId })
    .from(offer)
    .innerJoin(title, eq(title.id, offer.titleId))
    .where(and(...conditions));

  const positions = new Map(set.ids.map((id, index) => [id, index]));
  const matches: { id: string; score: number; anchorScore: number }[] = [];

  for (const row of eligible) {
    if (reference && row.id === reference.id) continue;
    const position = positions.get(row.id);
    if (position === undefined) continue;
    const offset = position * EMBEDDING_MODEL.dim;
    matches.push({
      id: row.id,
      score: dot(query, 0, data, offset, query.length),
      anchorScore:
        referenceOffset === null
          ? 0
          : dot(data, referenceOffset, data, offset, EMBEDDING_MODEL.dim),
    });
  }

  if (matches.length === 0) {
    return { titles: [], offers: {}, reference };
  }

  const pool =
    referenceOffset === null
      ? matches
      : matches
          .sort((a, b) => b.anchorScore - a.anchorScore)
          .slice(0, REFERENCE_POOL);

  if (options.query) {
    const lexical = await listLexicalScores(options.query);
    let maxLexical = 0;
    let secondLexical = 0;
    const scores = new Map<string, number>();

    for (const match of pool) {
      const score = lexical.get(match.id) ?? 0;
      if (score <= 0) continue;
      scores.set(match.id, score);
      if (score > maxLexical) {
        secondLexical = maxLexical;
        maxLexical = score;
      } else if (score > secondLexical) {
        secondLexical = score;
      }
    }

    if (maxLexical > 0) {
      const confidence = Math.max(0, 1 - secondLexical / maxLexical);
      const weight = LEXICAL_WEIGHT * confidence;

      if (weight > 0) {
        let minCosine = Infinity;
        let maxCosine = -Infinity;
        for (const match of pool) {
          minCosine = Math.min(minCosine, match.score);
          maxCosine = Math.max(maxCosine, match.score);
        }

        const span = maxCosine - minCosine || 1;
        for (const match of pool) {
          const semantic = (match.score - minCosine) / span;
          const terms = (scores.get(match.id) ?? 0) / maxLexical;
          match.score = (1 - weight) * semantic + weight * terms;
        }
      }
    }
  }

  const ranked = pool
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit ?? 18);
  const ids = ranked.map((match) => match.id);
  const result = await getTitlesWithOffers(region, ids);
  const order = new Map(ids.map((id, index) => [id, index]));
  const titles = [...result.titles].sort(
    (a, b) => (order.get(a.id) ?? ids.length) - (order.get(b.id) ?? ids.length),
  );

  return { titles, offers: result.offers, reference };
};
