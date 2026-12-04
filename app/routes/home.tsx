import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigation } from "react-router";
import { ArrowLeft, MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";
import { cn } from "cn";
import { FilterBar, type SearchStatus } from "~/components/filter-bar";
import { TitleCard } from "~/components/title-card";
import { buttonVariants } from "~/components/ui/button";
import { EMBEDDING_MODEL, EMBEDDING_MODEL_KEY } from "~/lib/ai/embedding";
import { embedQuery } from "~/lib/ai/embedding-client";
import { parseQueryConstraints } from "~/lib/ai/query";
import { countryFromRequest } from "~/lib/country.server";
import { countryName } from "~/lib/countries";
import {
  clearFilters,
  hasActiveFilters,
  MAX_LOADED_PAGES,
  parseFilters,
  toSearchParams,
  yearRangeActive,
  type Filters,
} from "~/lib/filters";
import { cached } from "~/server/cache.server";
import { listGenres } from "~/server/extras.server";
import {
  listProviders,
  listTitles,
  type OfferRow,
  type TitleRow,
} from "~/server/queries.server";
import type { Route } from "./+types/home";

interface SemanticResult {
  titles: TitleRow[];
  offers: Record<string, OfferRow[]>;
  reference: {
    id: string;
    name: string;
    year: number | null;
    kind: "movie" | "series";
  } | null;
}

type SemanticRequest = {
  kind: "movie" | "series" | undefined;
  minRating: number;
  maxRating: number | null;
  yearFrom: number | null;
  yearTo: number | null;
  genre: number | null;
  monetization: Filters["monetization"] | null;
  reference: string | null;
  services: number[];
  text: string;
};

type SemanticCacheEntry = {
  key: string;
  at: number;
  result: SemanticResult;
};

const SEMANTIC_CACHE_STORAGE_KEY = "obb:semantic-cache:v1";
const SEMANTIC_CACHE_TTL_MS = 15 * 60_000;
const SEMANTIC_CACHE_LIMIT = 20;
const semanticMemoryCache = new Map<string, SemanticCacheEntry>();
let semanticStoredCache: SemanticCacheEntry[] | null = null;

function isSemanticCacheEntry(value: unknown): value is SemanticCacheEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<SemanticCacheEntry>;
  return (
    typeof entry.key === "string" &&
    typeof entry.at === "number" &&
    !!entry.result &&
    Array.isArray(entry.result.titles) &&
    !!entry.result.offers &&
    typeof entry.result.offers === "object"
  );
}

function loadSemanticCache(): SemanticCacheEntry[] {
  if (semanticStoredCache) return semanticStoredCache;
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(SEMANTIC_CACHE_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    semanticStoredCache = Array.isArray(parsed)
      ? parsed.filter(isSemanticCacheEntry).slice(-SEMANTIC_CACHE_LIMIT)
      : [];
  } catch {
    semanticStoredCache = [];
  }
  return semanticStoredCache;
}

function persistSemanticCache() {
  if (!semanticStoredCache || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      SEMANTIC_CACHE_STORAGE_KEY,
      JSON.stringify(semanticStoredCache),
    );
  } catch {
    // A full or unavailable sessionStorage still leaves the memory cache.
  }
}

function isFreshSemanticCache(entry: SemanticCacheEntry) {
  return Date.now() - entry.at < SEMANTIC_CACHE_TTL_MS;
}

function readSemanticCache(key: string): SemanticResult | null {
  const memory = semanticMemoryCache.get(key);
  if (memory) {
    if (isFreshSemanticCache(memory)) return memory.result;
    semanticMemoryCache.delete(key);
  }

  const entries = loadSemanticCache();
  const entry = entries.find((candidate) => candidate.key === key);
  if (!entry) return null;
  if (!isFreshSemanticCache(entry)) {
    entries.splice(entries.indexOf(entry), 1);
    persistSemanticCache();
    return null;
  }
  semanticMemoryCache.set(key, entry);
  return entry.result;
}

function writeSemanticCache(key: string, result: SemanticResult) {
  const entry = { key, at: Date.now(), result };
  semanticMemoryCache.delete(key);
  semanticMemoryCache.set(key, entry);
  while (semanticMemoryCache.size > SEMANTIC_CACHE_LIMIT) {
    const oldest = semanticMemoryCache.keys().next().value;
    if (oldest === undefined) break;
    semanticMemoryCache.delete(oldest);
  }

  const entries = loadSemanticCache();
  const existing = entries.findIndex((candidate) => candidate.key === key);
  if (existing >= 0) entries.splice(existing, 1);
  entries.push(entry);
  semanticStoredCache = entries
    .filter(isFreshSemanticCache)
    .slice(-SEMANTIC_CACHE_LIMIT);
  persistSemanticCache();
}

function semanticCacheKey(
  query: string,
  country: string,
  request: SemanticRequest,
): string {
  return JSON.stringify([
    "v1",
    EMBEDDING_MODEL_KEY,
    // Country changes rows and offers even though the body omits it.
    country,
    query.trim().replace(/\s+/g, " ").toLowerCase(),
    request.kind ?? null,
    request.minRating,
    request.maxRating,
    request.yearFrom,
    request.yearTo,
    request.genre,
    request.monetization,
    request.reference,
    [...request.services].sort((a, b) => a - b),
  ]);
}

const TITLE = "Where to stream movies and series · OpenBingeBoard";
const GRID =
  "grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

export function meta() {
  const description =
    "Search films and series by keyword, or describe what you feel like watching. Compare streaming, rental, and purchase options with IMDb, Rotten Tomatoes, and Metacritic scores.";

  return [
    { title: TITLE },
    { name: "description", content: description },
    { property: "og:title", content: TITLE },
    { property: "og:description", content: description },
    { property: "og:site_name", content: "OpenBingeBoard" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const filters = parseFilters(request.url);
  const country = countryFromRequest(request);
  const [result, providers, genres] = await Promise.all([
    cached(`catalog:${country}:${JSON.stringify(filters)}`, 60_000, () =>
      listTitles(country, filters),
    ),
    cached(`providers:${country}`, 5 * 60_000, () => listProviders(country)),
    cached("genres", 60 * 60_000, listGenres),
  ]);

  return { filters, country, providers, genres, result };
}

function catalogHref(filters: Filters, patch: Partial<Filters> = {}) {
  const query = toSearchParams(filters, patch).toString();
  return query ? "/?" + query : "/";
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { filters, country, providers, genres, result } = loaderData;
  const hasFilters = hasActiveFilters(filters);
  const active = hasFilters || filters.q !== "" || filters.kind !== "all";
  const cleared = toSearchParams(clearFilters(filters)).toString();
  const clearFiltersHref = cleared ? "/?" + cleared : "/";
  const requestHref = filters.q
    ? "/request?q=" + encodeURIComponent(filters.q)
    : "/request";
  const location = useLocation();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // The results grid scrolls an inner container, so <ScrollRestoration>'s
  // window-level restore does not cover it. Restore by exact list signature:
  // country plus the search without the cumulative depth, because loading
  // more rows is still the same list.
  const restoreParams = new URLSearchParams(location.search);
  restoreParams.delete("loaded");
  const restoreQuery = restoreParams.toString();
  const scrollKey =
    "grid:" +
    country +
    ":" +
    location.pathname +
    (restoreQuery ? "?" + restoreQuery : "");
  const loadedRef = useRef(result.loaded);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const previousLoaded = loadedRef.current;
    loadedRef.current = result.loaded;
    // Appended rows must not move the viewport.
    if (result.loaded > previousLoaded) return;
    const saved = sessionStorage.getItem(scrollKey);
    // A saved offset means a return visit; otherwise this is a fresh
    // navigation (pagination, filters, search), so start at the top.
    const target = saved ? Number(saved) : 0;
    el.scrollTop = target;
    // Re-apply until the offset sticks so an intermediate layout clamp never
    // wins over the saved position.
    let tries = 0;
    const tick = () => {
      if (Math.abs(el.scrollTop - target) > 1 && tries++ < 10) {
        el.scrollTop = target;
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }, [scrollKey, result.loaded]);

  // A region switch replaces the rows without changing the URL, so drop the
  // cumulative depth unless this is already the first page.
  const countryRef = useRef(country);
  useEffect(() => {
    if (countryRef.current === country) return;
    countryRef.current = country;
    if (filters.loaded === undefined && filters.page <= 1) return;
    navigate(catalogHref(filters, { page: 1 }), {
      replace: true,
      preventScrollReset: true,
    });
  }, [country, filters, navigate]);

  const q = new URLSearchParams(location.search).get("q")?.trim() ?? "";
  const constraints = parseQueryConstraints(q);
  const constraintYear =
    constraints.decade !== undefined
      ? { from: constraints.decade, to: constraints.decade + 9 }
      : { from: null, to: null };
  // A visible year filter wins over a year mentioned in the prompt, matching
  // how the explicit kind control wins over kind words in the prompt.
  const semanticYear = yearRangeActive(filters.year)
    ? filters.year
    : constraintYear;

  // A query reads like a description when it names a title, carries
  // constraints, is long enough, or has few keyword matches.
  const needsMeaning =
    !filters.comingSoon &&
    result.personName === null &&
    constraints.text.length >= 3 &&
    (constraints.reference !== null ||
      constraints.minRating > 0 ||
      constraints.decade !== undefined ||
      result.titles.length <= 3 ||
      q.split(/\s+/).filter(Boolean).length >= 5);

  const semanticRequest: SemanticRequest = {
    kind: filters.kind !== "all" ? filters.kind : constraints.kind,
    minRating: Math.max(constraints.minRating, filters.minRating),
    maxRating: filters.maxRating,
    yearFrom: semanticYear.from,
    yearTo: semanticYear.to,
    genre: filters.genre,
    monetization: filters.monetization !== "all" ? filters.monetization : null,
    reference: constraints.reference,
    services: filters.providers,
    text: constraints.text,
  };
  const cacheKey = needsMeaning
    ? semanticCacheKey(q, country, semanticRequest)
    : null;

  const [search, setSearch] = useState<{
    q: string;
    key: string | null;
    enhanced: SemanticResult | null;
    failed: boolean;
  }>({ q: "", key: null, enhanced: null, failed: false });
  const cacheReady = useRef(false);
  useEffect(() => {
    cacheReady.current = true;
  }, []);
  // Reset per query and filter signature during render so a previous query's
  // results can never render under a new one. On client navigations a fresh
  // sessionStorage entry is placed in state on this render, so it never flashes
  // "refining". Hydration reads it in the effect instead.
  if (search.q !== q || search.key !== cacheKey) {
    const cached =
      cacheReady.current && cacheKey !== null
        ? readSemanticCache(cacheKey)
        : null;
    setSearch({ q, key: cacheKey, enhanced: cached, failed: false });
  }

  const enhanced =
    search.q === q && search.key === cacheKey ? search.enhanced : null;
  const failed =
    search.q === q && search.key === cacheKey ? search.failed : false;
  const searching = needsMeaning && !enhanced && !failed;

  let status: SearchStatus | undefined;
  if (searching) {
    status = { kind: "refining" };
  } else if (enhanced && (enhanced.titles.length > 0 || enhanced.reference)) {
    status = {
      kind: "done",
      count: enhanced.titles.length,
      anchor: enhanced.reference
        ? { id: enhanced.reference.id, name: enhanced.reference.name }
        : undefined,
    };
  }

  // Keyword results come from the full-text index. When the query reads like a
  // description, the browser re-ranks it by meaning once the model is ready.
  useEffect(() => {
    if (!searching || cacheKey === null) return;

    // A cache hit handles hydration, where the first render cannot read
    // sessionStorage without a mismatch. Client navigations hit it in render.
    const cached = readSemanticCache(cacheKey);
    if (cached) {
      setSearch((s) => (s.key === cacheKey ? { ...s, enhanced: cached } : s));
      return;
    }

    let canceled = false;
    (async () => {
      try {
        const vector = await embedQuery(constraints.text);
        const response = await fetch("/api/search/semantic", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            vector,
            model: EMBEDDING_MODEL_KEY,
            dim: EMBEDDING_MODEL.dim,
            kind: semanticRequest.kind,
            minRating: semanticRequest.minRating,
            maxRating: semanticRequest.maxRating ?? undefined,
            yearFrom: semanticRequest.yearFrom ?? undefined,
            yearTo: semanticRequest.yearTo ?? undefined,
            genre: semanticRequest.genre ?? undefined,
            monetization: semanticRequest.monetization ?? undefined,
            reference: semanticRequest.reference,
            services: semanticRequest.services,
            text: semanticRequest.text,
          }),
        });
        if (!response.ok) throw new Error("meaning-based search unavailable");
        const data = (await response.json()) as SemanticResult;
        // The result is valid for its key even if the user has moved on.
        writeSemanticCache(cacheKey, data);
        if (!canceled) {
          setSearch((s) => (s.key === cacheKey ? { ...s, enhanced: data } : s));
        }
      } catch {
        // The exact matches stay up when meaning-based ranking is unavailable.
        if (!canceled) {
          setSearch((s) => (s.key === cacheKey ? { ...s, failed: true } : s));
        }
      }
    })();

    return () => {
      canceled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, cacheKey]);

  const titles = enhanced ? enhanced.titles : result.titles;
  const offers = enhanced ? enhanced.offers : result.offers;
  const loaded = result.loaded;
  const canLoadMore =
    !enhanced && loaded < result.pageCount && loaded < MAX_LOADED_PAGES;
  const requestedLoaded = useRef<number | null>(null);

  // One load per list signature and depth, even when several observer
  // callbacks land before the navigation commits.
  useEffect(() => {
    requestedLoaded.current = null;
  }, [scrollKey, loaded]);

  const loadMore = useCallback(() => {
    if (!canLoadMore || requestedLoaded.current === loaded) return;
    requestedLoaded.current = loaded;
    navigate(catalogHref(filters, { page: 1, loaded: loaded + 1 }), {
      preventScrollReset: true,
    });
  }, [canLoadMore, filters, loaded, navigate]);

  // The grid scrolls its own container, so the observer root is that container
  // rather than the viewport. 600px of lead time starts the next page before
  // the end of the list is on screen.
  useEffect(() => {
    if (!canLoadMore || navigation.state !== "idle") return;
    const root = scrollerRef.current;
    const target = sentinelRef.current;
    if (!root || !target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root, rootMargin: "600px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [canLoadMore, loadMore, navigation.state]);

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">
        Films and series available in {countryName(country)}
      </h1>

      <FilterBar
        filters={filters}
        providers={providers}
        genres={genres}
        status={status}
        personName={result.personName}
        matchCount={
          active
            ? enhanced
              ? enhanced.titles.length
              : result.total
            : undefined
        }
      />

      <div
        ref={scrollerRef}
        onScroll={(event) => {
          sessionStorage.setItem(
            scrollKey,
            String(event.currentTarget.scrollTop),
          );
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]"
      >
        <section className="mx-auto max-w-7xl px-4 py-6">
          {titles.length === 0 ? (
            searching ? (
              <div aria-hidden className={cn("mt-5", GRID)}>
                {Array.from({ length: 12 }, (_, i) => (
                  <div key={i} className="flex flex-col gap-2">
                    <div className="aspect-[2/3] w-full animate-pulse bg-muted" />
                    <div className="h-3 w-3/4 animate-pulse bg-muted" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-start gap-4 border border-dashed border-border bg-card/40 p-8 md:p-12">
                <span className="grid size-11 place-items-center bg-muted text-muted-foreground">
                  <MagnifyingGlass weight="regular" className="size-5" />
                </span>
                <div>
                  <p className="text-base font-semibold">
                    {enhanced
                      ? "No close matches."
                      : active
                        ? "Nothing matches those filters."
                        : "No titles for " + countryName(country) + " yet."}
                  </p>
                  <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
                    Try a broader description, a wider rating range, or choose
                    another country in the sidebar.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={hasFilters ? clearFiltersHref : "/"}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    {hasFilters ? "Clear filters" : "Start over"}
                  </Link>
                  <Link
                    to={requestHref}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                  >
                    Request this title
                  </Link>
                </div>
              </div>
            )
          ) : (
            <div className={cn("mt-5", GRID)}>
              {titles.map((title) => (
                <TitleCard
                  key={title.id}
                  title={title}
                  offers={offers[title.id] ?? []}
                />
              ))}
            </div>
          )}
          {!enhanced && result.titles.length > 0 && (
            <div
              ref={canLoadMore ? sentinelRef : undefined}
              className="flex flex-col items-center gap-2 py-8 text-center"
            >
              <noscript>
                {loaded > 1 ? (
                  <a
                    href={catalogHref(filters, { page: loaded - 1 })}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                  >
                    <ArrowLeft weight="bold" className="size-3" />
                    Previous
                  </a>
                ) : null}
              </noscript>
              {canLoadMore ? (
                <a
                  href={catalogHref(filters, { page: loaded + 1 })}
                  onClick={(event) => {
                    if (
                      event.defaultPrevented ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    ) {
                      return;
                    }
                    event.preventDefault();
                    loadMore();
                  }}
                  className="text-[11px] font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Load more
                </a>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export function ErrorBoundary() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">
        Something went wrong.
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        The catalog query failed. Try again in a moment.
      </p>
      <Link
        to="/"
        className={cn(
          buttonVariants({ variant: "default", size: "sm" }),
          "mt-4",
        )}
      >
        Back to the catalog
      </Link>
    </main>
  );
}
