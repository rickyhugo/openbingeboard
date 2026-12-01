import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  ArrowRight,
  BookmarkSimple,
  Check,
  FilmSlate,
  Funnel,
  MagnifyingGlass,
  PlayCircle,
  SortAscending,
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
  SORT_ITEMS,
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
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { useIsMobile } from "~/hooks/use-mobile";
import { warmupEmbeddingModel } from "~/lib/ai/embedding-client";
import {
  activeFilterCount,
  panelFilterCount,
  clearFilters,
  EMPTY_YEAR,
  MONETIZATION_LABELS,
  ratingRangeLabel,
  toSearchParams,
  yearRangeLabel,
  type Filters,
} from "~/lib/filters";
import type { GenreRow } from "~/server/extras.server";
import type { ProviderRow } from "~/server/queries.server";

const COUNT_FORMAT = new Intl.NumberFormat("en-US");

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

function ResponsiveSurface({
  mobile,
  open,
  onOpenChange,
  trigger,
  title,
  header,
  footer,
  sheetFooter,
  className = "w-64",
  children,
}: {
  mobile: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  title: string;
  header?: ReactNode;
  footer?: ReactNode;
  sheetFooter?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  if (!mobile) {
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger render={trigger} />
        <PopoverContent align="start" className={className}>
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger render={trigger} />
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className={MOBILE_SHEET}
      >
        <div className={MOBILE_SHEET_HEADER}>
          <SheetTitle>{title}</SheetTitle>
          <SheetClose render={<Button variant="ghost" size="icon-sm" />}>
            <X weight="bold" />
            <span className="sr-only">Close</span>
          </SheetClose>
        </div>
        <div className={MOBILE_SHEET_BODY}>{children}</div>
        {sheetFooter ? (
          <div className={MOBILE_SHEET_FOOTER}>{sheetFooter}</div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function FilterBar({
  filters,
  providers,
  genres,
  status,
  personName,
  matchCount,
}: {
  filters: Filters;
  providers: readonly ProviderRow[];
  genres: readonly GenreRow[];
  status?: SearchStatus;
  personName?: string | null;
  matchCount?: number;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const { state, hydrated, saveFilter } = useProfile();
  const [query, setQuery] = useState(filters.q);
  const [viewName, setViewName] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [serviceDraft, setServiceDraft] = useState(filters.providers);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterDraft, setFilterDraft] = useState<Filters>(filters);

  useEffect(() => setQuery(filters.q), [filters.q]);

  function apply(patch: Partial<Filters>) {
    // A filter change starts a fresh list, so drop any cumulative depth too.
    const search = toSearchParams(filters, {
      ...patch,
      page: 1,
      loaded: undefined,
    }).toString();
    navigate(search ? "/?" + search : "/");
  }

  function applyServices() {
    apply({ providers: serviceDraft });
    setServicesOpen(false);
  }

  function applyFilters() {
    apply(filterDraft);
    setFiltersOpen(false);
  }

  function updateFilterDraft(patch: Partial<Filters>) {
    setFilterDraft((current) => ({ ...current, ...patch, page: 1 }));
  }

  const filterCount = panelFilterCount(filters);

  // "My services" preset: the services the user checked on their profile.
  const myServices = state.services.filter((id) =>
    providers.some((provider) => provider.id === id),
  );
  const myServicesActive =
    hydrated &&
    myServices.length > 0 &&
    filters.providers.length === myServices.length &&
    myServices.every((id) => filters.providers.includes(id));

  const serviceCount = filters.providers.length;
  const servicesLabel = myServicesActive
    ? "My services"
    : serviceCount === 0
      ? "All services"
      : serviceCount + (serviceCount === 1 ? " service" : " services");

  const chips: { key: string; label: string; clear: Partial<Filters> }[] = [];
  if (personName) {
    chips.push({ key: "person", label: personName, clear: { q: "" } });
  }
  if (filters.comingSoon) {
    chips.push({
      key: "comingSoon",
      label: "Coming soon",
      clear: { comingSoon: false },
    });
  }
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
      label:
        "Genre: " +
        (genres.find((genre) => genre.id === filters.genre)?.name ??
          String(filters.genre)),
      clear: { genre: null },
    });
  }
  if (!filters.comingSoon && filters.monetization !== "all") {
    chips.push({
      key: "monetization",
      label: MONETIZATION_LABELS[filters.monetization],
      clear: { monetization: "all" },
    });
  }
  for (const id of filters.comingSoon ? [] : filters.providers) {
    chips.push({
      key: "provider-" + id,
      label:
        providers.find((provider) => provider.id === id)?.name ?? String(id),
      clear: {
        providers: filters.providers.filter((provider) => provider !== id),
      },
    });
  }

  const servicesTrigger = (
    <button
      type="button"
      title="Streaming services"
      aria-label={isMobile ? "Streaming services" : undefined}
      className={cn(
        buttonVariants({ variant: "outline", size: "default" }),
        "px-2 sm:px-2.5",
        filters.providers.length > 0 && "border-foreground/40 bg-muted",
      )}
    >
      <PlayCircle weight="bold" />
      <span className="hidden max-w-[9rem] truncate sm:inline">
        {servicesLabel}
      </span>
    </button>
  );

  const filtersBody = (
    <div className="space-y-5">
      <section className="space-y-1.5">
        <p className="eyebrow">Genre</p>
        <GenreSelect
          genres={genres}
          value={filterDraft.genre}
          onChange={(genre) => updateFilterDraft({ genre })}
        />
      </section>

      {!filters.comingSoon && (
        <section className="space-y-1.5">
          <p className="eyebrow">Access</p>
          <AccessSelect
            value={filterDraft.monetization}
            onChange={(monetization) => updateFilterDraft({ monetization })}
          />
        </section>
      )}

      <section className="space-y-2">
        <p className="eyebrow">Released</p>
        <YearFilterSection
          value={filterDraft.year}
          comingSoon={filterDraft.comingSoon}
          onChange={(year) => updateFilterDraft({ year })}
          onComingSoonChange={(comingSoon) => updateFilterDraft({ comingSoon })}
        />
      </section>

      <section className="space-y-2">
        <p className="eyebrow">IMDb rating</p>
        <RatingFilterSection
          value={filterDraft}
          onChange={(rating) => updateFilterDraft(rating)}
        />
      </section>
    </div>
  );

  const filtersFooter = (
    <div className="flex items-center justify-between gap-2">
      <Button
        type="button"
        variant="ghost"
        onClick={() => setFilterDraft((current) => clearFilters(current))}
      >
        Reset all
      </Button>
      <Button type="button" onClick={applyFilters}>
        Apply filters
      </Button>
    </div>
  );

  const meta =
    status?.kind === "refining"
      ? { text: "searching…", label: "Searching" }
      : matchCount !== undefined
        ? {
            text: (
              <>
                {COUNT_FORMAT.format(matchCount)}
                <span aria-hidden="true" className="hidden sm:inline">
                  {" "}
                  {matchCount === 1 ? "match" : "matches"}
                </span>
                <span className="sr-only">
                  {" "}
                  {matchCount === 1 ? "match" : "matches"}
                </span>
              </>
            ),
            label:
              COUNT_FORMAT.format(matchCount) +
              (matchCount === 1 ? " match" : " matches"),
          }
        : null;

  return (
    <div className="z-30 shrink-0 border-b border-border/70 bg-card/85 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              apply({ q: query });
            }}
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
              className={meta ? "pr-24 pl-9 sm:pr-32" : "pr-16 pl-9"}
              onFocus={() => {
                // Start loading the model on intent, never on first paint.
                warmupEmbeddingModel().catch(() => {});
              }}
            />
            {meta ? (
              <span
                className="pointer-events-none absolute top-1/2 right-16 -translate-y-1/2 font-mono text-[10px] text-muted-foreground"
                aria-live="polite"
                aria-label={meta.label}
              >
                {meta.text}
              </span>
            ) : null}
            {query && (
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
            )}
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
                onClick={() =>
                  apply({
                    kind: option.value,
                    // Coming soon is a movie-only view.
                    ...(option.value === "series" ? { comingSoon: false } : {}),
                  })
                }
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

          {!filters.comingSoon && (
            <ResponsiveSurface
              mobile={isMobile}
              open={servicesOpen}
              onOpenChange={(open) => {
                setServicesOpen(open);
                if (open) setServiceDraft(filters.providers);
              }}
              trigger={servicesTrigger}
              title="Services"
              header={<PopoverTitle>Services</PopoverTitle>}
              footer={
                <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setServiceDraft([])}
                  >
                    Reset
                  </Button>
                  <Button type="button" onClick={applyServices}>
                    Apply
                  </Button>
                </div>
              }
              sheetFooter={
                <Button
                  type="button"
                  className="w-full"
                  onClick={applyServices}
                >
                  Apply
                </Button>
              }
              className="max-h-[min(32rem,70vh)] w-72 max-w-[calc(100vw-2rem)]"
            >
              <ProviderPicker
                providers={providers}
                myServices={myServices}
                value={serviceDraft}
                onChange={setServiceDraft}
              />
            </ResponsiveSurface>
          )}

          <ResponsiveSurface
            mobile={isMobile}
            open={filtersOpen}
            onOpenChange={(open) => {
              setFiltersOpen(open);
              if (open) setFilterDraft(filters);
            }}
            trigger={
              <button
                type="button"
                title="Filters"
                aria-label="Filters"
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "px-2 md:px-2.5",
                )}
              >
                <Funnel weight="bold" />
                <span className="hidden md:inline">Filters</span>
                {filterCount > 0 && (
                  <span className="grid size-4 place-items-center bg-foreground font-mono text-[10px] font-semibold text-background">
                    {filterCount}
                  </span>
                )}
              </button>
            }
            title="Filters"
            footer={
              <div className="border-t border-border/70 pt-2.5">
                {filtersFooter}
              </div>
            }
            sheetFooter={filtersFooter}
            className="w-80 max-w-[calc(100vw-2rem)]"
          >
            {filtersBody}
          </ResponsiveSurface>

          {!filters.comingSoon && (
            <>
              <div className="hidden sm:block">
                <SortSelect
                  value={filters.sort}
                  onChange={(sort) => apply({ sort })}
                />
              </div>

              <Sheet open={sortOpen} onOpenChange={setSortOpen}>
                <SheetTrigger
                  type="button"
                  title="Sort order"
                  aria-label="Sort order"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "default" }),
                    "px-2 sm:hidden",
                  )}
                >
                  <SortAscending weight="bold" />
                </SheetTrigger>
                <SheetContent side="bottom" className={MOBILE_SHEET}>
                  <div className={MOBILE_SHEET_HEADER}>
                    <SheetTitle>Sort</SheetTitle>
                    <SheetClose
                      render={<Button variant="ghost" size="icon-sm" />}
                    >
                      <X weight="bold" />
                      <span className="sr-only">Close</span>
                    </SheetClose>
                  </div>
                  <div className={MOBILE_SHEET_BODY}>
                    {SORT_ITEMS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => {
                          apply({ sort: item.value });
                          setSortOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between border-b border-border/60 py-3 text-left text-sm last:border-b-0",
                          filters.sort === item.value
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {item.label}
                        {filters.sort === item.value ? (
                          <Check weight="bold" className="size-4" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                </SheetContent>
              </Sheet>
            </>
          )}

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
            <PopoverContent className="w-64">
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

        {(chips.length > 0 || (status?.kind === "done" && status.anchor)) && (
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
            {chips.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const search = toSearchParams(
                    clearFilters(filters),
                  ).toString();
                  navigate(search ? "/?" + search : "/");
                }}
                className="ml-1 text-[11px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Clear all
              </button>
            )}
            {status && (
              <div
                role="status"
                className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 pl-1"
              >
                {status.kind === "done" && status.anchor && (
                  <span className="text-[11px] text-muted-foreground">
                    Anchored to{" "}
                    <Link
                      to={"/title/" + encodeURIComponent(status.anchor.id)}
                      className="font-medium underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground hover:decoration-foreground"
                    >
                      {status.anchor.name}
                    </Link>
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
