import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  ArrowRight,
  BookmarkSimple,
  CalendarBlank,
  FilmSlate,
  Funnel,
  MagnifyingGlass,
  PlayCircle,
  SquaresFour,
  TelevisionSimple,
  X,
} from "@phosphor-icons/react/dist/ssr";
import { cn } from "cn";
import {
  AccessSelect,
  GenreSelect,
  ProviderPicker,
  RatingFilterSection,
  SortSelect,
  YearFilterSection,
} from "~/components/filter-controls";
import { useProfile } from "~/components/profile-provider";
import { Button, buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { useIsMobile } from "~/hooks/use-mobile";
import {
  activeFilterCount,
  clearFilters,
  DEFAULT_FILTERS,
  EMPTY_YEAR,
  MONETIZATION_LABELS,
  ratingRangeLabel,
  toSearchParams,
  yearRangeActive,
  yearRangeLabel,
  yearTriggerLabel,
  type Filters,
} from "~/lib/filters";
import type { GenreRow } from "~/server/extras.server";
import type { ProviderRow } from "~/server/queries.server";

export type SearchStatus =
  | { kind: "refining" }
  | { kind: "done"; count: number; anchor?: { id: string; name: string } };

const KINDS = [
  { value: "all", label: "All", icon: SquaresFour },
  { value: "movie", label: "Films", icon: FilmSlate },
  { value: "series", label: "Series", icon: TelevisionSimple },
] as const;

const MOBILE_SHEET = "data-[side=bottom]:h-dvh gap-0 p-0";
const MOBILE_SHEET_HEADER =
  "sticky top-0 z-10 flex shrink-0 items-center justify-between border-b border-border bg-popover px-4 py-3";
const MOBILE_SHEET_BODY =
  "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4";
const MOBILE_SHEET_FOOTER =
  "sticky bottom-0 z-10 shrink-0 border-t border-border bg-popover p-4";

export function FilterBar({
  filters,
  providers,
  genres,
  status,
  resultCount,
}: {
  filters: Filters;
  providers: readonly ProviderRow[];
  genres: readonly GenreRow[];
  status?: SearchStatus;
  resultCount: number;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const { state, hydrated, saveFilter } = useProfile();
  const [query, setQuery] = useState(filters.q);
  const [viewName, setViewName] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [serviceDraft, setServiceDraft] = useState(filters.providers);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [releasedOpen, setReleasedOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Filters>(filters);

  useEffect(() => setQuery(filters.q), [filters.q]);
  useEffect(() => {
    setServiceDraft(filters.providers);
  }, [filters.providers.join(",")]);

  function apply(patch: Partial<Filters>) {
    const params = toSearchParams(filters, { ...patch, page: 1 });
    const search = params.toString();
    navigate(search ? "/?" + search : "/");
  }

  function applyDraft() {
    apply(draft);
    setSheetOpen(false);
  }

  function applyServices() {
    apply({ providers: serviceDraft });
    setServicesOpen(false);
  }

  function resetAll() {
    navigate("/");
    setFiltersOpen(false);
    setSheetOpen(false);
  }

  function clearAllFilters() {
    const params = toSearchParams(clearFilters(filters));
    const search = params.toString();
    navigate(search ? "/?" + search : "/");
  }

  function updateDraft(patch: Partial<Filters>) {
    setDraft((current) => ({ ...current, ...patch, page: 1 }));
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply({ q: query });
  }

  const providerName = (id: number) =>
    providers.find((provider) => provider.id === id)?.name ?? String(id);
  const genreName = (id: number) =>
    genres.find((genre) => genre.id === id)?.name ?? String(id);

  const filterCount = activeFilterCount(filters);
  const yearActive = yearRangeActive(filters.year);

  // "My services" preset: the services the user checked on their profile.
  const myServices = state.services.filter((id) =>
    providers.some((provider) => provider.id === id),
  );
  const myServicesActive =
    hydrated &&
    myServices.length > 0 &&
    filters.providers.length === myServices.length &&
    myServices.every((id) => filters.providers.includes(id));

  const servicesLabel = myServicesActive
    ? "My services"
    : filters.providers.length === 0
      ? "All services"
      : filters.providers.length +
        (filters.providers.length === 1 ? " service" : " services");

  const chips: { key: string; label: string; clear: Partial<Filters> }[] = [];
  const yearLabel = yearRangeLabel(filters.year);
  if (yearLabel) {
    chips.push({ key: "year", label: yearLabel, clear: { year: EMPTY_YEAR } });
  }
  const ratingLabel = ratingRangeLabel(filters);
  if (ratingLabel) {
    chips.push({
      key: "rating",
      label: ratingLabel,
      clear: { minRating: 0, maxRating: null },
    });
  }
  if (filters.genre !== null) {
    chips.push({
      key: "genre",
      label: "Genre: " + genreName(filters.genre),
      clear: { genre: null },
    });
  }
  if (filters.monetization !== "all") {
    chips.push({
      key: "monetization",
      label: MONETIZATION_LABELS[filters.monetization],
      clear: { monetization: "all" },
    });
  }
  for (const id of filters.providers) {
    chips.push({
      key: "provider-" + id,
      label: providerName(id),
      clear: {
        providers: filters.providers.filter((provider) => provider !== id),
      },
    });
  }

  return (
    <div className="z-30 shrink-0 border-b border-border/70 bg-card/85 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <form
            onSubmit={submitSearch}
            className="relative w-full sm:w-auto sm:min-w-52 sm:flex-1 md:max-w-sm"
          >
            <MagnifyingGlass
              weight="bold"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search or describe what you want to watch"
              aria-label="Search titles"
              enterKeyHint="search"
              className="pr-16 pl-9"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  apply({ q: "" });
                }}
                className="absolute top-1/2 right-9 grid size-6 -translate-y-1/2 place-items-center text-muted-foreground transition-colors hover:text-foreground"
              >
                <X weight="bold" className="size-3.5" />
              </button>
            ) : null}
            <button
              type="submit"
              aria-label="Search"
              className="absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <ArrowRight weight="bold" className="size-3.5" />
            </button>
          </form>

          <div className="flex h-8 items-center border border-border bg-card/60 p-0">
            {KINDS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => apply({ kind: option.value })}
                aria-pressed={filters.kind === option.value}
                aria-label={option.label}
                title={option.label}
                className={cn(
                  "flex h-7 w-7 items-center justify-center px-0 text-[11px] font-medium transition-colors sm:w-auto sm:px-3",
                  filters.kind === option.value
                    ? "bg-foreground text-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <option.icon weight="bold" className="size-3.5 sm:hidden" />
                <span className="hidden sm:inline">{option.label}</span>
              </button>
            ))}
          </div>

          {isMobile ? (
            <Sheet
              open={servicesOpen}
              onOpenChange={(open) => {
                setServicesOpen(open);
                if (open) setServiceDraft(filters.providers);
              }}
            >
              <SheetTrigger
                type="button"
                title="Streaming services"
                aria-label="Streaming services"
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "px-2 sm:px-2.5",
                  filters.providers.length > 0 &&
                    "border-foreground/40 bg-muted",
                )}
              >
                <PlayCircle weight="bold" />
                <span className="hidden max-w-[9rem] truncate sm:inline">
                  {servicesLabel}
                </span>
              </SheetTrigger>
              <SheetContent
                side="bottom"
                showCloseButton={false}
                className={MOBILE_SHEET}
              >
                <div className={MOBILE_SHEET_HEADER}>
                  <SheetTitle>Services</SheetTitle>
                  <button
                    type="button"
                    onClick={applyServices}
                    className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Done
                  </button>
                </div>
                <div className={MOBILE_SHEET_BODY}>
                  <ProviderPicker
                    providers={providers}
                    myServices={myServices}
                    value={serviceDraft}
                    onChange={setServiceDraft}
                  />
                </div>
                <div className={MOBILE_SHEET_FOOTER}>
                  <Button
                    type="button"
                    className="w-full"
                    onClick={applyServices}
                  >
                    Apply
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          ) : (
            <Popover open={servicesOpen} onOpenChange={setServicesOpen}>
              <PopoverTrigger
                type="button"
                title="Streaming services"
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "px-2 sm:px-2.5",
                  filters.providers.length > 0 &&
                    "border-foreground/40 bg-muted",
                )}
              >
                <PlayCircle weight="bold" />
                <span className="hidden max-w-[9rem] truncate sm:inline">
                  {servicesLabel}
                </span>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-72 max-w-[calc(100vw-2rem)]"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <PopoverTitle>Services</PopoverTitle>
                  <button
                    type="button"
                    onClick={() => setServiceDraft([])}
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                </div>
                <ProviderPicker
                  providers={providers}
                  myServices={myServices}
                  value={serviceDraft}
                  onChange={setServiceDraft}
                />
                <div className="flex items-center justify-end border-t border-border/70 pt-2.5">
                  <Button type="button" size="sm" onClick={applyServices}>
                    Apply
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          )}

          {isMobile ? (
            <Sheet open={releasedOpen} onOpenChange={setReleasedOpen}>
              <SheetTrigger
                type="button"
                title="Released"
                aria-label="Filter by release year"
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "max-w-[8.5rem] px-2 sm:px-2.5",
                  yearActive && "border-foreground/40 bg-muted",
                )}
              >
                <CalendarBlank weight="bold" />
                <span className="truncate">
                  {yearTriggerLabel(filters.year)}
                </span>
              </SheetTrigger>
              <SheetContent
                side="bottom"
                showCloseButton={false}
                className={MOBILE_SHEET}
              >
                <div className={MOBILE_SHEET_HEADER}>
                  <SheetTitle>Released</SheetTitle>
                  <button
                    type="button"
                    onClick={() => setReleasedOpen(false)}
                    className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Done
                  </button>
                </div>
                <div className={MOBILE_SHEET_BODY}>
                  <YearFilterSection
                    value={filters.year}
                    onChange={(year) => apply({ year })}
                  />
                </div>
              </SheetContent>
            </Sheet>
          ) : (
            <Popover open={releasedOpen} onOpenChange={setReleasedOpen}>
              <PopoverTrigger
                type="button"
                title="Released"
                aria-label="Filter by release year"
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "max-w-[8.5rem] px-2 sm:px-2.5",
                  yearActive && "border-foreground/40 bg-muted",
                )}
              >
                <CalendarBlank weight="bold" />
                <span className="truncate">
                  {yearTriggerLabel(filters.year)}
                </span>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64">
                <YearFilterSection
                  value={filters.year}
                  onChange={(year) => apply({ year })}
                />
              </PopoverContent>
            </Popover>
          )}

          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger
              type="button"
              title="Filters"
              aria-label="Filters"
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "hidden px-2 md:inline-flex md:px-2.5",
              )}
            >
              <Funnel weight="bold" />
              <span className="hidden sm:inline">Filters</span>
              {filterCount > 0 ? (
                <span className="grid size-4 place-items-center bg-foreground font-mono text-[10px] font-semibold text-background">
                  {filterCount}
                </span>
              ) : null}
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-80 max-w-[calc(100vw-2rem)]"
            >
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Genre
                </span>
                <GenreSelect
                  genres={genres}
                  value={filters.genre}
                  onChange={(genre) => apply({ genre })}
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Access
                </span>
                <AccessSelect
                  value={filters.monetization}
                  onChange={(monetization) => apply({ monetization })}
                />
              </div>
              <section className="space-y-2">
                <p className="eyebrow">IMDb rating</p>
                <RatingFilterSection
                  value={filters}
                  onChange={(rating) => apply(rating)}
                />
              </section>
              <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetAll}
                >
                  Reset all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setFiltersOpen(false)}
                >
                  Done
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <Sheet
            open={sheetOpen}
            onOpenChange={(open) => {
              setSheetOpen(open);
              if (open) setDraft(filters);
            }}
          >
            <SheetTrigger
              type="button"
              title="Filters"
              aria-label="Filters"
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "px-2 md:hidden",
              )}
            >
              <Funnel weight="bold" />
              {filterCount > 0 ? (
                <span className="grid size-4 place-items-center bg-foreground font-mono text-[10px] font-semibold text-background">
                  {filterCount}
                </span>
              ) : null}
            </SheetTrigger>
            <SheetContent
              side="bottom"
              showCloseButton={false}
              className={MOBILE_SHEET}
            >
              <div className={MOBILE_SHEET_HEADER}>
                <SheetTitle>Filters</SheetTitle>
                <button
                  type="button"
                  onClick={() => setDraft(DEFAULT_FILTERS)}
                  className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear all
                </button>
              </div>

              <div className={MOBILE_SHEET_BODY}>
                <div className="space-y-5">
                  <section className="space-y-2">
                    <p className="eyebrow">Released</p>
                    <YearFilterSection
                      value={draft.year}
                      onChange={(year) => updateDraft({ year })}
                    />
                  </section>

                  <section className="space-y-1.5">
                    <p className="eyebrow">Genre</p>
                    <GenreSelect
                      genres={genres}
                      value={draft.genre}
                      onChange={(genre) => updateDraft({ genre })}
                      side="top"
                    />
                  </section>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Access
                    </span>
                    <AccessSelect
                      value={draft.monetization}
                      onChange={(monetization) => updateDraft({ monetization })}
                    />
                  </div>

                  <section className="space-y-2">
                    <p className="eyebrow">IMDb rating</p>
                    <RatingFilterSection
                      value={draft}
                      onChange={(rating) => updateDraft(rating)}
                    />
                  </section>

                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="eyebrow">Services</p>
                      {draft.providers.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => updateDraft({ providers: [] })}
                          className="text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                    <ProviderPicker
                      providers={providers}
                      myServices={myServices}
                      value={draft.providers}
                      onChange={(nextProviders) =>
                        updateDraft({
                          providers: [...nextProviders],
                        })
                      }
                    />
                  </section>

                  <section className="space-y-1.5">
                    <p className="eyebrow">Sort</p>
                    <SortSelect
                      value={draft.sort}
                      onChange={(sort) => updateDraft({ sort })}
                      className="w-full"
                    />
                  </section>
                </div>
              </div>

              <div className={MOBILE_SHEET_FOOTER}>
                <Button type="button" className="w-full" onClick={applyDraft}>
                  Show {resultCount} {resultCount === 1 ? "result" : "results"}
                </Button>
              </div>
            </SheetContent>
          </Sheet>

          <div className="hidden sm:block">
            <SortSelect
              value={filters.sort}
              onChange={(sort) => apply({ sort })}
            />
          </div>

          <Popover open={saveOpen} onOpenChange={setSaveOpen}>
            <PopoverTrigger
              type="button"
              disabled={!hydrated}
              title="Save this view"
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                "px-2 sm:px-2.5",
              )}
            >
              <BookmarkSimple weight="bold" />
              <span className="hidden sm:inline">Save</span>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64">
              <p className="text-sm font-semibold">Save this view</p>
              <p className="text-[11px] text-muted-foreground">
                Keep the current filters one click away.
              </p>
              <Input
                value={viewName}
                onChange={(event) => setViewName(event.target.value)}
                placeholder="e.g. Netflix 8+"
                aria-label="View name"
              />
              <Button
                type="button"
                size="sm"
                disabled={!viewName.trim()}
                onClick={() => {
                  saveFilter(viewName, location.search);
                  setViewName("");
                  setSaveOpen(false);
                }}
              >
                Save view
              </Button>
            </PopoverContent>
          </Popover>
        </div>

        {chips.length > 0 || status ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => apply(chip.clear)}
                className="inline-flex h-6 items-center gap-1 border border-border bg-card px-2.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                {chip.label}
                <X weight="bold" className="size-3 opacity-50" />
              </button>
            ))}
            {chips.length > 0 ? (
              <button
                type="button"
                onClick={clearAllFilters}
                className="ml-1 text-[11px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Clear all
              </button>
            ) : null}
            {status ? (
              <div
                role="status"
                className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 pl-1"
              >
                {status.kind === "refining" ? (
                  <span className="font-mono text-[10px] text-muted-foreground">
                    refining results…
                  </span>
                ) : status.count > 0 ? (
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {status.count} {status.count === 1 ? "match" : "matches"}
                  </span>
                ) : null}
                {status.kind === "done" && status.anchor ? (
                  <span className="text-[11px] text-muted-foreground">
                    Anchored to{" "}
                    <Link
                      to={"/title/" + encodeURIComponent(status.anchor.id)}
                      className="font-medium underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground hover:decoration-foreground"
                    >
                      {status.anchor.name}
                    </Link>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
