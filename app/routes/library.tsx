import { useEffect, useRef } from "react";
import {
  data,
  Link,
  useLocation,
  useNavigate,
  useRouteLoaderData,
} from "react-router";
import {
  BookmarkSimple,
  CheckCircle,
  Sparkle,
} from "@phosphor-icons/react/dist/ssr";
import { StickyBreadcrumbs } from "~/components/breadcrumbs";
import { LibraryGrid } from "~/components/library-grid";
import { Button, buttonVariants } from "~/components/ui/button";
import { useProfile } from "~/components/profile-provider";
import { cn } from "cn";
import type { loader as rootLoader } from "~/root";
import type { Route } from "./+types/library";

export async function loader({ params }: Route.LoaderArgs) {
  if (params.mode !== "watched" && params.mode !== "want") {
    throw data("Not found", { status: 404 });
  }
  return { mode: params.mode };
}

export function meta({ loaderData }: Route.MetaArgs) {
  const mode = loaderData?.mode ?? "watched";
  return [
    {
      title:
        (mode === "watched" ? "Watched" : "Want to watch") +
        " · OpenBingeBoard",
    },
  ];
}

export default function Library({ loaderData }: Route.ComponentProps) {
  const { mode } = loaderData;
  const navigate = useNavigate();
  const location = useLocation();
  const root = useRouteLoaderData<typeof rootLoader>("root");
  const country = root?.country ?? "SE";
  const { state, hydrated } = useProfile();
  const ids = mode === "watched" ? state.watched : state.want;
  const orderedIds = [...ids].reverse();
  const label = mode === "watched" ? "Watched" : "Want to watch";
  const scrollerRef = useRef<HTMLDivElement>(null);

  // The grid scrolls an inner container, so <ScrollRestoration>'s
  // window-level restore does not cover it. Restore by list path. The grid
  // fetches its titles asynchronously, so the scroller may be too short on
  // mount; re-apply the saved offset once its content grows.
  const scrollKey = "grid:" + location.pathname;
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const saved = sessionStorage.getItem(scrollKey);
    // Saved offset means a return visit (e.g. back from a title); otherwise
    // this is a fresh navigation — start at top.
    if (!saved) {
      el.scrollTop = 0;
      return;
    }
    const target = Number(saved);
    const apply = () => {
      if (el.scrollHeight > target) el.scrollTop = target;
    };
    apply();
    if (el.scrollTop === target) return;
    const observer = new ResizeObserver(apply);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [scrollKey]);

  function surprise() {
    if (ids.length === 0) return;
    const id = ids[Math.floor(Math.random() * ids.length)];
    navigate("/title/" + encodeURIComponent(id));
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <StickyBreadcrumbs
        topClassName="top-0"
        items={[
          { label: "My profile", to: "/profile" },
          { label: "Your library" },
          { label },
        ]}
      />

      <section className="shrink-0 border-b border-border/70">
        <div className="mx-auto max-w-7xl px-4 pt-6 pb-8 md:pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{label}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {hydrated
                  ? ids.length +
                    (ids.length === 1 ? " title saved." : " titles saved.")
                  : "Loading..."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={surprise}
                disabled={!hydrated || ids.length === 0}
              >
                <Sparkle weight="bold" />
                Surprise me
              </Button>
              <Link
                to="/"
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                Browse catalogue
              </Link>
            </div>
          </div>
        </div>
      </section>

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
        <div className="mx-auto max-w-7xl px-4 pt-6 md:pt-8">
          <div className="inline-flex items-center border border-border bg-card/60 p-0.5">
            <Link
              to="/library/watched"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 px-3 text-[11px] font-medium transition-colors",
                mode === "watched"
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <CheckCircle weight="bold" className="size-3.5" />
              Watched
              <span className="opacity-60">{state.watched.length}</span>
            </Link>
            <Link
              to="/library/want"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 px-3 text-[11px] font-medium transition-colors",
                mode === "want"
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <BookmarkSimple weight="bold" className="size-3.5" />
              Want to watch
              <span className="opacity-60">{state.want.length}</span>
            </Link>
          </div>
        </div>

        <section className="mx-auto max-w-7xl px-4 py-8 md:pb-10">
          {hydrated ? (
            <LibraryGrid
              ids={orderedIds}
              region={country}
              empty={
                mode === "watched"
                  ? "Mark titles as watched from their detail pages and they will show up here."
                  : "Add titles to your watchlist from their detail pages and they will show up here."
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="space-y-2">
                  <div className="aspect-[2/3] animate-pulse bg-muted" />
                  <div className="h-3 w-3/4 animate-pulse bg-muted" />
                  <div className="h-2.5 w-1/2 animate-pulse bg-muted" />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
