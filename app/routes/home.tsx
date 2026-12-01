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

const TITLE = "Where to stream movies and series · OpenBingeBoard";
const COUNT = new Intl.NumberFormat("en-US");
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
    constraints.text.length >= 3 &&
    (constraints.reference !== null ||
      constraints.minRating > 0 ||
      constraints.decade !== undefined ||
      result.titles.length <= 3 ||
      q.split(/\s+/).filter(Boolean).length >= 5);

  const [search, setSearch] = useState<{
    q: string;
    enhanced: SemanticResult | null;
    failed: boolean;
  }>({ q: "", enhanced: null, failed: false });
  // Reset per query during render so a previous query's results can never
  // render under a new one.
  if (search.q !== q) setSearch({ q, enhanced: null, failed: false });

  const enhanced = search.q === q ? search.enhanced : null;
  const searching = needsMeaning && !enhanced && !search.failed;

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
    if (!searching) return;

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
            kind: filters.kind !== "all" ? filters.kind : constraints.kind,
            minRating: Math.max(constraints.minRating, filters.minRating),
            maxRating: filters.maxRating ?? undefined,
            yearFrom: semanticYear.from ?? undefined,
            yearTo: semanticYear.to ?? undefined,
            genre: filters.genre ?? undefined,
            monetization:
              filters.monetization !== "all" ? filters.monetization : undefined,
            reference: constraints.reference,
            services: filters.providers,
          }),
        });
        if (!response.ok) throw new Error("meaning-based search unavailable");
        const data = (await response.json()) as SemanticResult;
        if (!canceled) {
          setSearch((s) => (s.q === q ? { ...s, enhanced: data } : s));
        }
      } catch {
        // The exact matches stay up when meaning-based ranking is unavailable.
        if (!canceled) {
          setSearch((s) => (s.q === q ? { ...s, failed: true } : s));
        }
      }
    })();

    return () => {
      canceled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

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
                <Link
                  to={hasFilters ? clearFiltersHref : "/"}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {hasFilters ? "Clear filters" : "Start over"}
                </Link>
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
              <p
                role="status"
                aria-live="polite"
                className="text-[11px] text-muted-foreground"
              >
                Showing {COUNT.format(result.titles.length)} of{" "}
                {COUNT.format(result.total)}
              </p>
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
              ) : loaded >= result.pageCount ? (
                <span className="text-[11px] text-muted-foreground">
                  End of results
                </span>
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
