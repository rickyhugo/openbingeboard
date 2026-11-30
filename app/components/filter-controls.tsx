import { useEffect, useState, type ReactNode } from "react";
import { CaretUpDown, Check, Checks } from "@phosphor-icons/react/dist/ssr";
import { cn } from "cn";
import { ProviderLogo } from "~/components/provider-logo";
import { Input } from "~/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  EMPTY_YEAR,
  MONETIZATION_LABELS,
  RATING_PRESETS,
  RATING_SELECT_ITEMS,
  RATING_SPECIFIC_SELECT_ITEMS,
  ratingFilterMode,
  SORT_LABELS,
  SORTS,
  YEAR_PRESETS,
  YEAR_SELECT_ITEMS,
  yearFilterMode,
  type FilterMode,
  type Monetization,
  type RatingBounds,
  type Sort,
  type YearRange,
} from "~/lib/filters";
import type { GenreRow } from "~/server/extras.server";
import type { ProviderRow } from "~/server/queries.server";

const ACCESS_ITEMS = (
  Object.entries(MONETIZATION_LABELS) as [Monetization, string][]
).map(([value, label]) => ({ value, label }));

const SORT_ITEMS = SORTS.map((value) => ({
  value,
  label: SORT_LABELS[value],
}));

const FILTER_MODES = [
  { value: "presets", label: "Presets" },
  { value: "specific", label: "Specific" },
  { value: "range", label: "Range" },
] as const satisfies readonly { value: FilterMode; label: string }[];

// The section's stored bounds decide the mode, so a URL or a cleared filter
// moves the tab with it. A local choice only moves the tab until the bounds
// change again.
function useFilterMode(derived: FilterMode) {
  const [mode, setMode] = useState(derived);

  useEffect(() => setMode(derived), [derived]);

  return [mode, setMode] as const;
}

function FilterModeTabs({
  mode,
  onModeChange,
  label,
  presets,
  specific,
  range,
}: {
  mode: FilterMode;
  onModeChange: (mode: FilterMode) => void;
  label: string;
  presets: ReactNode;
  specific: ReactNode;
  range: ReactNode;
}) {
  return (
    <Tabs
      value={mode}
      onValueChange={(next) => onModeChange(next as FilterMode)}
    >
      <TabsList className="w-full" aria-label={label}>
        {FILTER_MODES.map((item) => (
          <TabsTrigger key={item.value} value={item.value}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="presets">{presets}</TabsContent>
      <TabsContent value="specific">{specific}</TabsContent>
      <TabsContent value="range">{range}</TabsContent>
    </Tabs>
  );
}

export function YearPresetList({
  value,
  onChange,
}: {
  value: YearRange;
  onChange: (year: YearRange) => void;
}) {
  return (
    <div className="space-y-0.5">
      {YEAR_PRESETS.map((preset) => {
        const active =
          preset.range.from === value.from && preset.range.to === value.to;
        return (
          <button
            key={preset.label}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(preset.range)}
            className={cn(
              "flex h-7 w-full items-center justify-between px-2 text-left text-xs transition-colors hover:bg-muted",
              active && "bg-muted/60",
            )}
          >
            <span>{preset.label}</span>
            {active ? <Check weight="bold" className="size-3.5" /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function YearRangeFields({
  value,
  onChange,
}: {
  value: YearRange;
  onChange: (year: YearRange) => void;
}) {
  function setFrom(raw: string) {
    const from = raw === "any" ? null : Number(raw);
    const to =
      from !== null && value.to !== null && from > value.to ? from : value.to;
    onChange({ from, to });
  }

  function setTo(raw: string) {
    const to = raw === "any" ? null : Number(raw);
    const from =
      to !== null && value.from !== null && value.from > to ? to : value.from;
    onChange({ from, to });
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          From
        </span>
        <Select
          value={value.from === null ? "any" : String(value.from)}
          onValueChange={(next) => setFrom(String(next))}
          items={YEAR_SELECT_ITEMS}
        >
          <SelectTrigger className="w-full" aria-label="Released from year">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {YEAR_SELECT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      <label className="space-y-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          To
        </span>
        <Select
          value={value.to === null ? "any" : String(value.to)}
          onValueChange={(next) => setTo(String(next))}
          items={YEAR_SELECT_ITEMS}
        >
          <SelectTrigger className="w-full" aria-label="Released to year">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {YEAR_SELECT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
    </div>
  );
}

export function YearSpecificSelect({
  value,
  onChange,
}: {
  value: YearRange;
  onChange: (year: YearRange) => void;
}) {
  const exact =
    value.from !== null && value.from === value.to ? value.from : null;

  return (
    <Select
      value={exact === null ? "any" : String(exact)}
      onValueChange={(next) =>
        onChange(
          next === "any"
            ? { ...EMPTY_YEAR }
            : { from: Number(next), to: Number(next) },
        )
      }
      items={YEAR_SELECT_ITEMS}
    >
      <SelectTrigger className="w-full" aria-label="Specific release year">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {YEAR_SELECT_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function YearFilterSection({
  value,
  onChange,
}: {
  value: YearRange;
  onChange: (year: YearRange) => void;
}) {
  const [mode, setMode] = useFilterMode(yearFilterMode(value));

  return (
    <FilterModeTabs
      mode={mode}
      onModeChange={setMode}
      label="Released filter mode"
      presets={<YearPresetList value={value} onChange={onChange} />}
      specific={<YearSpecificSelect value={value} onChange={onChange} />}
      range={<YearRangeFields value={value} onChange={onChange} />}
    />
  );
}

function GenreOption({
  label,
  active,
  onSelect,
}: {
  label: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted",
        active && "bg-muted/60",
      )}
    >
      <span className="truncate">{label}</span>
      {active ? <Check weight="bold" className="size-3.5 shrink-0" /> : null}
    </button>
  );
}

export function GenreSelect({
  genres,
  value,
  onChange,
  side = "bottom",
}: {
  genres: readonly GenreRow[];
  value: number | null;
  onChange: (genre: number | null) => void;
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = genres.find((genre) => genre.id === value) ?? null;
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? genres.filter((genre) => genre.name.toLowerCase().includes(needle))
    : genres;

  function choose(genre: number | null) {
    onChange(genre);
    setQuery("");
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-8 w-full items-center justify-between gap-1.5 border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-xs whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50"
      >
        <span className="line-clamp-1 flex-1">
          {selected?.name ?? "All genres"}
        </span>
        <CaretUpDown
          weight="bold"
          className="pointer-events-none size-4 shrink-0 text-muted-foreground"
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side={side}
        aria-label="Genres"
        className="w-(--anchor-width) min-w-56 gap-1 p-0"
      >
        <div className="border-b border-border/70 p-2">
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (needle && matches[0]) choose(matches[0].id);
            }}
            placeholder="Search genres"
            aria-label="Search genres"
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {needle ? null : (
            <GenreOption
              label="All genres"
              active={value === null}
              onSelect={() => choose(null)}
            />
          )}
          {matches.map((genre) => (
            <GenreOption
              key={genre.id}
              label={genre.name}
              active={genre.id === value}
              onSelect={() => choose(genre.id)}
            />
          ))}
          {needle && matches.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">
              No genres found.
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function AccessSelect({
  value,
  onChange,
}: {
  value: Monetization;
  onChange: (value: Monetization) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as Monetization)}
      items={ACCESS_ITEMS}
    >
      <SelectTrigger className="w-full" aria-label="How to watch">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ACCESS_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function RatingPresetList({
  value,
  onChange,
}: {
  value: RatingBounds;
  onChange: (rating: RatingBounds) => void;
}) {
  return (
    <div className="space-y-0.5">
      {RATING_PRESETS.map((preset) => {
        const active =
          preset.minRating === value.minRating &&
          preset.maxRating === value.maxRating;
        return (
          <button
            key={preset.label}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange({
                minRating: preset.minRating,
                maxRating: preset.maxRating,
              })
            }
            className={cn(
              "flex h-7 w-full items-center justify-between px-2 text-left text-xs transition-colors hover:bg-muted",
              active && "bg-muted/60",
            )}
          >
            <span>{preset.label}</span>
            {active ? <Check weight="bold" className="size-3.5" /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function RatingRangeFields({
  value,
  onChange,
}: {
  value: RatingBounds;
  onChange: (rating: RatingBounds) => void;
}) {
  function setMin(raw: string) {
    const minRating = raw === "any" ? 0 : Number(raw);
    const maxRating =
      minRating > 0 && value.maxRating !== null && minRating > value.maxRating
        ? minRating
        : value.maxRating;
    onChange({ minRating, maxRating });
  }

  function setMax(raw: string) {
    const maxRating = raw === "any" ? null : Number(raw);
    const minRating =
      maxRating !== null && maxRating < value.minRating
        ? maxRating
        : value.minRating;
    onChange({ minRating, maxRating });
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          From
        </span>
        <Select
          value={value.minRating === 0 ? "any" : String(value.minRating)}
          onValueChange={(next) => setMin(String(next))}
          items={RATING_SELECT_ITEMS}
        >
          <SelectTrigger className="w-full" aria-label="Minimum IMDb rating">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RATING_SELECT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      <label className="space-y-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          To
        </span>
        <Select
          value={value.maxRating === null ? "any" : String(value.maxRating)}
          onValueChange={(next) => setMax(String(next))}
          items={RATING_SELECT_ITEMS}
        >
          <SelectTrigger className="w-full" aria-label="Maximum IMDb rating">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RATING_SELECT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
    </div>
  );
}

export function RatingSpecificSelect({
  value,
  onChange,
}: {
  value: RatingBounds;
  onChange: (rating: RatingBounds) => void;
}) {
  const exact =
    value.maxRating !== null && value.minRating === value.maxRating
      ? value.minRating
      : null;

  return (
    <Select
      value={exact === null ? "any" : String(exact)}
      onValueChange={(next) =>
        onChange(
          next === "any"
            ? { minRating: 0, maxRating: null }
            : { minRating: Number(next), maxRating: Number(next) },
        )
      }
      items={RATING_SPECIFIC_SELECT_ITEMS}
    >
      <SelectTrigger className="w-full" aria-label="Specific IMDb rating">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {RATING_SPECIFIC_SELECT_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function RatingFilterSection({
  value,
  onChange,
}: {
  value: RatingBounds;
  onChange: (rating: RatingBounds) => void;
}) {
  const [mode, setMode] = useFilterMode(ratingFilterMode(value));

  return (
    <FilterModeTabs
      mode={mode}
      onModeChange={setMode}
      label="IMDb rating filter mode"
      presets={<RatingPresetList value={value} onChange={onChange} />}
      specific={<RatingSpecificSelect value={value} onChange={onChange} />}
      range={<RatingRangeFields value={value} onChange={onChange} />}
    />
  );
}

export function SortSelect({
  value,
  onChange,
  className,
}: {
  value: Sort;
  onChange: (value: Sort) => void;
  className?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as Sort)}
      items={SORT_ITEMS}
    >
      <SelectTrigger
        className={cn("w-auto", className)}
        aria-label="Sort order"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SORT_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ProviderPicker({
  providers,
  myServices,
  value,
  onChange,
}: {
  providers: readonly ProviderRow[];
  myServices: readonly number[];
  value: readonly number[];
  onChange: (providers: number[]) => void;
}) {
  const myServicesActive =
    myServices.length > 0 &&
    value.length === myServices.length &&
    myServices.every((id) => value.includes(id));

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={myServices.length === 0}
        title={
          myServices.length === 0
            ? "Choose services first"
            : "Show only the services you checked"
        }
        aria-pressed={myServicesActive}
        onClick={() => onChange(myServicesActive ? [] : [...myServices])}
        className={cn(
          "flex w-full items-center gap-2 px-2 py-1.5 text-xs transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50",
          myServicesActive && "bg-muted/60",
        )}
      >
        <Checks weight="bold" className="size-3.5" />
        <span className="flex-1 text-left">My services</span>
        {myServicesActive ? <Check weight="bold" className="size-3.5" /> : null}
      </button>

      <div className="max-h-64 space-y-0.5 overflow-y-auto border-t border-border/70 pt-1 pr-1">
        {providers.map((provider) => {
          const checked = value.includes(provider.id);
          return (
            <label
              key={provider.id}
              className={cn(
                "flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs transition-colors hover:bg-muted",
                checked && "bg-muted/60",
              )}
            >
              <input
                type="checkbox"
                className="size-3.5 accent-foreground"
                checked={checked}
                onChange={() =>
                  onChange(
                    checked
                      ? value.filter((id) => id !== provider.id)
                      : [...value, provider.id],
                  )
                }
              />
              <ProviderLogo
                path={provider.logoPath}
                name={provider.name}
                className="h-5 w-5"
              />
              <span className="truncate">{provider.name}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
