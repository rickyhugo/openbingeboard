import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  data,
  isRouteErrorResponse,
  Link,
  useLocation,
  useNavigate,
} from "react-router";
import { ArrowLeft, ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { cn } from "cn";
import { StickyBreadcrumbs } from "~/components/breadcrumbs";
import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import { RatingBadge } from "~/components/rating-badge";
import { SimilarTitles } from "~/components/similar-titles";
import { TitleScores } from "~/components/title-scores";
import { TitleActions } from "~/components/title-actions";
import { TitleCast } from "~/components/title-cast";
import { TitleOffers } from "~/components/title-offers";
import { countryFromRequest } from "~/lib/country.server";
import { countryName } from "~/lib/countries";
import {
  formatReleaseDate,
  formatRuntime,
  imdbUrl,
  initials,
  posterUrl,
} from "~/lib/tmdb";
import { cached } from "~/server/cache.server";
import { getImdbStats } from "~/server/extras.server";
import { getTitle } from "~/server/queries.server";
import { getSimilarTitles } from "~/server/similar.server";
import type { Route } from "./+types/title";

export function meta({ loaderData }: Route.MetaArgs) {
  const name = loaderData?.title.name ?? "Title";
  const description = `Find where you can stream ${name}. Compare rental and purchase options, with IMDb, Rotten Tomatoes, and Metacritic scores.`;

  return [
    { title: `${name} · Where to stream · OpenBingeBoard` },
    { name: "description", content: description },
    {
      property: "og:title",
      content: `${name} · Where to stream · OpenBingeBoard`,
    },
    { property: "og:description", content: description },
    { property: "og:site_name", content: "OpenBingeBoard" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ];
}

function backLabel(from: string): string {
  const url = new URL(from, "http://localhost");
  if (url.pathname === "/library/watched") return "Back to Watched";
  if (url.pathname === "/library/want") return "Back to Want to watch";
  const kind = url.searchParams.get("kind");
  if (kind === "movie") return "Back to film results";
  if (kind === "series") return "Back to series results";
  if (url.searchParams.get("q")) return "Back to search results";
  if (url.searchParams.get("providers")) return "Back to your services";
  return "Back to results";
}

// document.referrer covers a title opened in a new tab, where router state
// does not exist. It describes the document that linked here, so the label
// names that page rather than a generic "back".
function referrerLabel(from: string): string {
  const url = new URL(from, "http://localhost");
  if (url.pathname.startsWith("/title/")) return "Back to the previous title";
  if (url.pathname === "/" && !url.search) return "Back to the catalog";
  if (
    url.pathname === "/" ||
    url.pathname === "/library/watched" ||
    url.pathname === "/library/want" ||
    url.searchParams.has("q") ||
    url.searchParams.has("kind") ||
    url.searchParams.has("providers")
  ) {
    return backLabel(from);
  }
  return "Back to the previous page";
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const country = countryFromRequest(request);
  const title = await cached(`title:${country}:${params.id}`, 60_000, () =>
    getTitle(country, params.id),
  );

  if (!title) {
    throw data("Title not found", { status: 404 });
  }

  const imdb = title.ratings.find((rating) => rating.source === "imdb");
  const [stats, similar] = await Promise.all([
    imdb
      ? cached(`imdb-stats:${imdb.score}`, 10 * 60_000, () =>
          getImdbStats(imdb.score),
        )
      : null,
    getSimilarTitles(country, title.id),
  ]);

  return { title, stats, country, similar };
}

export default function Title({ loaderData }: Route.ComponentProps) {
  const { title, stats, country, similar } = loaderData;
  const location = useLocation();
  const navigate = useNavigate();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [tabReferrer, setTabReferrer] = useState<string | null>(null);
  const landingUrl = useRef(location.pathname + location.search);

  // Title-to-title navigation keeps this component mounted; start each page
  // at the top instead of inheriting the previous page's scroll offset.
  useLayoutEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);
  const { from, fromLabel } = (location.state ?? {}) as {
    from?: string;
    fromLabel?: string;
  };
  const fromPath =
    typeof from === "string" && from.startsWith("/") ? from : undefined;
  // A title referrer walks history, which keeps a chain of related titles
  // unwindable and restores each page's original referrer. A list referrer
  // links to the exact filtered URL instead.
  const fromTitle = fromPath?.startsWith("/title/") ?? false;
  const fromList = fromTitle ? undefined : fromPath;
  const backToTitle = fromLabel
    ? "Back to " + fromLabel
    : "Back to the previous title";

  // A link opened in a new tab carries no router state, but the browser still
  // reports the linking document. Read it only on the URL this page landed on,
  // since document.referrer does not change during client-side navigation.
  useEffect(() => {
    const current = location.pathname + location.search;
    if (fromPath || current !== landingUrl.current) {
      setTabReferrer(null);
      return;
    }
    if (!document.referrer) return;
    let url: URL;
    try {
      url = new URL(document.referrer);
    } catch {
      return;
    }
    const referrer = url.pathname + url.search;
    if (url.origin !== window.location.origin || referrer === current) return;
    setTabReferrer(referrer);
  }, [fromPath, location.pathname, location.search]);
  const backTarget =
    fromTitle && fromPath
      ? { to: fromPath, label: backToTitle, history: true }
      : fromList
        ? { to: fromList, label: backLabel(fromList), history: false }
        : tabReferrer
          ? {
              to: tabReferrer,
              label: referrerLabel(tabReferrer),
              history: false,
            }
          : { to: "/", label: "Back to the catalog", history: false };
  const trailKind = fromList
    ? new URL(fromList, "http://localhost").searchParams.get("kind")
    : null;
  // Location-based trail, not history: the hierarchy is always
  // Catalog / [Films | Series] / Title.
  const crumbs = [
    { label: "Catalog", to: "/" },
    ...(trailKind === "movie" || trailKind === "series"
      ? [
          {
            label: trailKind === "movie" ? "Films" : "Series",
            to: "/?kind=" + trailKind,
          },
        ]
      : []),
    { label: title.name },
  ];
  const poster = posterUrl(title.posterPath, "w500");
  const runtime = formatRuntime(title.runtime);
  const imdb = imdbUrl(title.imdbId);
  const comingSoon = title.comingSoon === 1 && title.offers.length === 0;
  const release = comingSoon
    ? formatReleaseDate(title.releaseDate, true)
    : null;
  const facts = [
    title.year,
    release ? "Digital " + release : null,
    runtime ? (title.kind === "series" ? `${runtime}/ep` : runtime) : null,
  ].filter(Boolean);

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <StickyBreadcrumbs
        topClassName="top-0"
        items={crumbs}
        leading={
          backTarget.history ? (
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label={backTarget.label}
              title={backTarget.label}
              className="-ml-1 grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft weight="bold" className="size-4" />
            </button>
          ) : (
            <Link
              to={backTarget.to}
              aria-label={backTarget.label}
              title={backTarget.label}
              className="-ml-1 grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft weight="bold" className="size-4" />
            </Link>
          )
        }
      />

      <div
        ref={scrollerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]"
      >
        <section className="border-b border-border/70">
          <div className="mx-auto max-w-7xl px-4 pt-6 pb-10 md:pb-12">
            <div className="mt-7 grid gap-8 md:grid-cols-[220px_1fr] lg:grid-cols-[260px_1fr] lg:gap-12">
              <div className="mx-auto w-full max-w-[220px] md:mx-0 md:max-w-none">
                <div className="aspect-[2/3] overflow-hidden border bg-muted">
                  {poster ? (
                    <img
                      src={poster}
                      alt={`Poster for ${title.name}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-muted text-2xl text-muted-foreground">
                      {initials(title.name)}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {title.ratings.map((rating) => (
                    <RatingBadge
                      key={rating.source}
                      source={rating.source}
                      score={rating.score}
                      scale={rating.scale}
                    />
                  ))}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px] text-muted-foreground">
                  <Badge
                    variant="outline"
                    className="font-mono text-[9px] uppercase tracking-widest"
                  >
                    {title.kind === "series" ? "Series" : "Film"}
                  </Badge>
                  {comingSoon && (
                    <Badge
                      variant="secondary"
                      className="font-mono text-[9px] uppercase tracking-widest"
                    >
                      Coming soon
                    </Badge>
                  )}
                  {facts.map((value, index) => (
                    <span key={value} className="flex items-center gap-2.5">
                      {index > 0 ? <span className="opacity-40">·</span> : null}
                      {value}
                    </span>
                  ))}
                </div>

                <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">
                  {title.name}
                </h1>

                {title.genres.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {title.genres.map((genre) => (
                      <Badge key={genre} variant="secondary">
                        {genre}
                      </Badge>
                    ))}
                  </div>
                )}

                {title.overview && (
                  <p className="mt-4 max-w-3xl text-sm leading-6 text-muted-foreground md:text-[15px]">
                    {title.overview}
                  </p>
                )}

                <TitleActions titleId={title.id} />

                {imdb && (
                  <a
                    href={imdb}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                  >
                    Open on IMDb
                    <ArrowUpRight weight="bold" className="size-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-8 md:py-10">
          <p className="eyebrow">Where to watch in {countryName(country)}</p>

          {comingSoon ? (
            <div className="mt-4 border border-dashed border-border bg-card/40 p-6 text-sm text-muted-foreground">
              Not streaming yet. The announced digital release in{" "}
              {countryName(country)} is{" "}
              {formatReleaseDate(title.releaseDate, true) ?? "not confirmed"}.
            </div>
          ) : title.offers.length === 0 ? (
            <div className="mt-4 border border-dashed border-border bg-card/40 p-6 text-sm text-muted-foreground">
              No availability in {countryName(country)} recorded right now. It
              may have left a service since the last refresh.
            </div>
          ) : (
            <TitleOffers
              offers={title.offers}
              titleName={title.name}
              region={country}
            />
          )}
        </section>

        {(title.cast.length > 0 || title.directors.length > 0) && (
          <section className="mx-auto max-w-7xl border-t border-border/70 px-4 py-8 md:py-10">
            <TitleCast
              kind={title.kind}
              cast={title.cast}
              directors={title.directors}
            />
          </section>
        )}

        <section className="mx-auto max-w-7xl border-t border-border/70 px-4 py-8 md:py-10">
          <TitleScores ratings={title.ratings} stats={stats} />
        </section>

        {similar.titles.length >= 3 && (
          <section className="mx-auto max-w-7xl border-t border-border/70 px-4 py-8 md:py-10">
            <SimilarTitles
              sourceName={title.name}
              titles={similar.titles}
              offers={similar.offers}
            />
          </section>
        )}
      </div>
    </main>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <main className="mx-auto w-full min-h-0 max-w-3xl flex-1 overflow-y-auto overscroll-contain px-4 py-16">
      <p className="eyebrow">{notFound ? "404" : "Error"}</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        {notFound
          ? "That title is not in the catalog."
          : "Something went wrong."}
      </h1>
      <Link
        to="/"
        className={`${buttonVariants({ variant: "outline", size: "sm" })} mt-4`}
      >
        Back to the catalog
      </Link>
    </main>
  );
}
