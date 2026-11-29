import { useState } from "react";
import { Link, useRouteLoaderData } from "react-router";
import {
  ArrowRight,
  Check,
  MagnifyingGlass,
  PlayCircle,
} from "@phosphor-icons/react/dist/ssr";
import { cn } from "cn";
import { ProviderLogo } from "~/components/provider-logo";
import { StickyBreadcrumbs } from "~/components/breadcrumbs";
import { useProfile } from "~/components/profile-provider";
import { buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import type { loader as rootLoader } from "~/root";

export function meta() {
  return [{ title: "Your services · OpenBingeBoard" }];
}

export default function Services() {
  const data = useRouteLoaderData<typeof rootLoader>("root");
  const providers = data?.providers ?? [];
  const { state, hydrated, hasService, toggleService } = useProfile();
  const [query, setQuery] = useState("");
  const alpha = [...providers].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  const selected = alpha.filter((provider) =>
    state.services.includes(provider.id),
  );
  const needle = query.trim().toLocaleLowerCase();
  const filtered = alpha.filter((provider) =>
    provider.name.toLocaleLowerCase().includes(needle),
  );
  const servicesQuery =
    selected.length > 0
      ? "/?providers=" + selected.map((provider) => provider.id).join(",")
      : "/";

  if (!hydrated) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-xl font-semibold tracking-tight">Your services</h1>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[76px] animate-pulse border border-border bg-muted/60"
            />
          ))}
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <header className="mx-auto w-full max-w-6xl px-4 pt-10 md:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Your services
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              They filter the catalogue and appear in the sidebar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={servicesQuery} className={buttonVariants({ size: "sm" })}>
              <PlayCircle weight="bold" />
              Browse {selected.length > 0 ? "my services" : "catalogue"}
            </Link>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]">
        <StickyBreadcrumbs
          topClassName="top-0"
          maxW="max-w-6xl"
          items={[
            { label: "My profile", to: "/profile" },
            { label: "Your services" },
          ]}
        />
        <section className="mx-auto max-w-6xl px-4 pb-10 pt-10 md:pb-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">All services</h2>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {selected.length} of {alpha.length} selected
            </p>
          </div>

          <div className="relative mt-4 max-w-sm">
            <MagnifyingGlass
              weight="bold"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search services"
              aria-label="Search services"
              className=" pl-9"
            />
          </div>

          {filtered.length === 0 ? (
            <p className="mt-4 border border-dashed border-border bg-card/40 p-5 text-sm text-muted-foreground">
              No services match &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((provider) => {
                const active = hasService(provider.id);
                return (
                  <button
                    key={provider.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleService(provider.id)}
                    className={cn(
                      "group flex items-center gap-3 border p-3 text-left transition-all",
                      active
                        ? "border-foreground/40 bg-muted"
                        : "border-border bg-card hover:border-foreground/20 hover:bg-muted/40",
                    )}
                  >
                    <ProviderLogo
                      path={provider.logoPath}
                      name={provider.name}
                      className="size-10"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {provider.name}
                    </span>
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center border transition-colors",
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-transparent",
                      )}
                    >
                      <Check weight="bold" className="size-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
