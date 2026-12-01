import { and, asc, eq } from "drizzle-orm";
import { getDb } from "~/db/client.server";
import { titleEmbedding } from "~/db/schema";
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY } from "~/lib/ai/embedding";
import { cached } from "~/server/cache.server";

const VECTOR_CACHE_TTL = 10 * 60 * 1000;

export interface VectorSet {
  ids: string[];
  vectors: string[];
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

// Every reader of the title vectors shares one cache entry per isolate. The
// catalog only changes on ingest, so decoding the set once is enough.
export const loadTitleVectors = (): Promise<VectorSet> =>
  cached(
    "semantic-vectors:v1:" + EMBEDDING_MODEL_KEY,
    VECTOR_CACHE_TTL,
    listVectors,
  );

export function decodeVector(value: string): Float32Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Float32Array(bytes.buffer);
}

export function normalize(vector: readonly number[]): Float32Array | null {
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

export function decodeSet(set: VectorSet): Float32Array | null {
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

export function dot(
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
