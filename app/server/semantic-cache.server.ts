// Cache key for a semantic search. It must cover every input that can change
// the result: the normalised query vector, the prompt text, every filter, the
// region and the embedding model. The vector is a few hundred float32 values,
// so hash its words directly instead of stringifying them. Two independent
// FNV-1a lanes make an accidental collision between two different queries
// negligible.

export interface SemanticSearchKey {
  region: string;
  services: readonly number[];
  kind: "movie" | "series" | null;
  minRating: number;
  maxRating: number | null;
  yearFrom: number | null;
  yearTo: number | null;
  genre: number | null;
  monetization: string | null;
  reference: string | null;
  query: string | null;
  limit: number;
  model: string;
  dim: number;
}

const FNV_PRIME = 0x01000193;
const FNV_OFFSET = 0x811c9dc5;
const LANE_TWO = 0x9e3779b9;

function hashVector(vector: Float32Array): string {
  const words = new Uint32Array(
    vector.buffer,
    vector.byteOffset,
    vector.length,
  );
  let low = FNV_OFFSET;
  let high = LANE_TWO;

  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    low = Math.imul(low ^ word, FNV_PRIME);
    high = Math.imul(high ^ word, 0x85ebca6b);
  }

  // Final avalanche so a one-word change flips roughly half the bits.
  low ^= low >>> 16;
  low = Math.imul(low, 0x7feb352d);
  low ^= low >>> 15;
  high ^= high >>> 13;
  high = Math.imul(high, 0xc2b2ae35);
  high ^= high >>> 16;

  return (low >>> 0).toString(36) + "-" + (high >>> 0).toString(36);
}

export function semanticSearchCacheKey(
  vector: Float32Array,
  key: SemanticSearchKey,
): string {
  // Service order never changes the SQL result, so sort it to share entries.
  const services = [...key.services].sort((left, right) => left - right);

  return (
    "semantic-search:v1:" +
    key.model +
    ":" +
    key.dim +
    ":" +
    key.region +
    ":" +
    hashVector(vector) +
    ":" +
    JSON.stringify({
      kind: key.kind,
      minRating: key.minRating,
      maxRating: key.maxRating,
      yearFrom: key.yearFrom,
      yearTo: key.yearTo,
      genre: key.genre,
      monetization: key.monetization,
      reference: key.reference,
      query: key.query,
      limit: key.limit,
      services,
    })
  );
}
