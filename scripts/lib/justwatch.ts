// JustWatch is the source for each provider's own offer URL. TMDB only gives
// a regional watch page, so every ingest path that writes offers asks this
// resolver first. One implementation keeps the query, retry behavior, and
// pacing identical across ingest, refresh, import, and the link backfill.
type Kind = "movie" | "series";

export interface JustWatchTitle {
  kind: Kind;
  name: string;
  searchTitle?: string | null;
  year: number | null;
}

export interface JustWatchOptions {
  // The resolver owns pacing so callers cannot accidentally hammer the API.
  delayMs?: number;
}

interface JwOffer {
  monetizationType?: string;
  standardWebURL?: string;
  package?: { packageId?: number };
}

interface JwNode {
  objectType?: string;
  content?: { title?: string; originalReleaseYear?: number };
  offers?: JwOffer[];
}

interface JwResponse {
  data?: {
    popularTitles?: { edges?: { node: JwNode }[] };
  };
}

const JUSTWATCH_URL = "https://apis.justwatch.com/graphql";
const JUSTWATCH_QUERY =
  "query($country: Country!, $language: Language!, $first: Int!, $filter: TitleFilter) { popularTitles(country: $country, first: $first, filter: $filter) { edges { node { objectType content(country: $country, language: $language) { title originalReleaseYear } offers(country: $country, platform: WEB) { monetizationType standardWebURL package { packageId } } } } } }";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
const DEFAULT_DELAY_MS = 100;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Returns provider keys ("providerId:monetization") mapped to the provider's
// own URL. Null means the request failed; an empty map means JustWatch had no
// matching title or offer.
export async function justwatchLinks(
  title: JustWatchTitle,
  linkRegion: string,
  options: JustWatchOptions = {},
): Promise<Map<string, string> | null> {
  const queryTitle = title.searchTitle?.trim() || title.name.trim();
  const delayMs = Math.max(0, options.delayMs ?? DEFAULT_DELAY_MS);

  try {
    if (!queryTitle) return null;

    const body = JSON.stringify({
      query: JUSTWATCH_QUERY,
      variables: {
        country: linkRegion,
        language: "en",
        first: 5,
        filter: { searchQuery: queryTitle },
      },
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(JUSTWATCH_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
          },
          body,
          signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
          if (response.status === 429 || response.status >= 500) {
            await sleep(1000 * (attempt + 1));
            continue;
          }
          return null;
        }

        const json = (await response.json()) as JwResponse;
        const wanted = title.kind === "movie" ? "MOVIE" : "SHOW";
        const nodes = (json.data?.popularTitles?.edges ?? [])
          .map((edge) => edge.node)
          .filter((node) => node.objectType === wanted);
        const chosen =
          (title.year
            ? nodes.find(
                (node) => node.content?.originalReleaseYear === title.year,
              )
            : undefined) ?? nodes[0];
        const links = new Map<string, string>();

        for (const offer of chosen?.offers ?? []) {
          const providerId = offer.package?.packageId;
          const monetization = offer.monetizationType?.toLowerCase();
          if (!providerId || !monetization || !offer.standardWebURL) continue;
          links.set(providerId + ":" + monetization, offer.standardWebURL);
        }

        return links;
      } catch {
        if (attempt === 0) await sleep(500);
      }
    }

    return null;
  } finally {
    await sleep(delayMs);
  }
}
