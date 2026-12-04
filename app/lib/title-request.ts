const IMDB_ID = /^tt\d+$/i;
const IMDB_URL = /(?:^|\/\/|\.)imdb\.com\/title\/(tt\d+)(?:[/?#]|$)/i;
const TMDB_URL =
  /(?:^|\/\/|\.)themoviedb\.org\/(movie|tv)\/(\d+)(?:-|[/?#]|$)/i;

export const TITLE_REQUEST_QUERY_MAX = 200;
export const TITLE_REQUEST_QUEUE_LIMIT = 100;

export type RequestKind = "movie" | "series";

export type TitleRequestTarget =
  | { type: "imdb"; imdbId: string; requestKey: string }
  | {
      type: "tmdb";
      tmdbId: number;
      kind: RequestKind;
      requestKey: string;
    }
  | { type: "name"; name: string; requestKey: string };

export interface ParsedTitleRequest {
  query: string;
  target: TitleRequestTarget;
}

// Request keys only fold case and whitespace, so two people who type the same
// title share one row even when their spacing differs.
export function requestNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

// Matching is stricter on the letters themselves: TMDB search results may
// differ from a person's typing only by case, punctuation, or accents.
export function titleMatchKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function titleMatchKeys(name: string): Set<string> {
  const key = titleMatchKey(name);
  return new Set([key, key.replace(/\s+/g, "")]);
}

export function titleNamesMatch(
  query: string,
  names: readonly (string | null | undefined)[],
): boolean {
  const wanted = titleMatchKeys(query);
  return names.some((name) => {
    if (!name) return false;
    const keys = titleMatchKeys(name);
    return [...keys].some((key) => wanted.has(key));
  });
}

export function parseTitleRequest(raw: string): ParsedTitleRequest | null {
  const query = raw.trim().slice(0, TITLE_REQUEST_QUERY_MAX);
  if (!query) return null;

  const imdbId = query.match(IMDB_ID)?.[0] ?? query.match(IMDB_URL)?.[1];
  if (imdbId) {
    const normalized = imdbId.toLowerCase();
    return {
      query,
      target: {
        type: "imdb",
        imdbId: normalized,
        requestKey: "imdb:" + normalized,
      },
    };
  }

  const tmdb = query.match(TMDB_URL);
  if (tmdb) {
    const tmdbId = Number(tmdb[2]);
    if (Number.isSafeInteger(tmdbId) && tmdbId > 0) {
      const kind: RequestKind =
        tmdb[1].toLowerCase() === "movie" ? "movie" : "series";
      return {
        query,
        target: {
          type: "tmdb",
          tmdbId,
          kind,
          requestKey: "tmdb:" + kind + ":" + tmdbId,
        },
      };
    }
  }

  return {
    query,
    target: {
      type: "name",
      name: query,
      requestKey: "q:" + requestNameKey(query),
    },
  };
}
