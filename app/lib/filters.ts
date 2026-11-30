export const PAGE_SIZE = 24;
export const MAX_PAGE = 500;

export const SORTS = ["rating", "year", "popularity", "title"] as const;
export type Sort = (typeof SORTS)[number];

export const MONETIZATIONS = ["all", "flatrate", "rent", "buy"] as const;
export type Monetization = (typeof MONETIZATIONS)[number];

export const KINDS = ["all", "movie", "series"] as const;
export type Kind = (typeof KINDS)[number];

export const YEAR_MIN = 1900;

const CURRENT_YEAR = new Date().getFullYear();

// The custom range needs a couple of years past today for decade presets.
export const YEAR_MAX = Math.max(CURRENT_YEAR, 2029);

// Legacy URLs and saved views only ever wrote one of these decade starts.
export const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960] as const;

const YEAR_OPTIONS: number[] = [];
for (let year = YEAR_MAX; year >= YEAR_MIN; year -= 1) {
  YEAR_OPTIONS.push(year);
}

export const YEAR_SELECT_ITEMS = [
  { value: "any", label: "Any year" },
  ...YEAR_OPTIONS.map((year) => ({ value: String(year), label: String(year) })),
];

export interface YearRange {
  from: number | null;
  to: number | null;
}

export const EMPTY_YEAR: YearRange = { from: null, to: null };

export const YEAR_PRESETS = [
  { label: "Any year", range: EMPTY_YEAR },
  { label: "2020s", range: { from: 2020, to: 2029 } },
  { label: "2010s", range: { from: 2010, to: 2019 } },
  { label: "2000s", range: { from: 2000, to: 2009 } },
  { label: "1990s", range: { from: 1990, to: 1999 } },
  { label: "1980s", range: { from: 1980, to: 1989 } },
  { label: "1970s", range: { from: 1970, to: 1979 } },
  { label: "1960s", range: { from: 1960, to: 1969 } },
  { label: "Before 1960", range: { from: null, to: 1959 } },
] as const satisfies readonly { label: string; range: YearRange }[];

export interface RatingBounds {
  minRating: number;
  maxRating: number | null;
}

// Custom bounds and exact scores share a tenth-point scale. Zero is the off
// floor, so the selects start at 0.1 and offer "Any" separately.
export const RATING_RANGE_OPTIONS = Array.from(
  { length: 101 },
  (_, index) => index / 10,
);

export function formatRating(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export const RATING_SELECT_ITEMS = [
  { value: "any", label: "Any" },
  ...RATING_RANGE_OPTIONS.filter((rating) => rating > 0).map((rating) => ({
    value: String(rating),
    label: formatRating(rating),
  })),
];

export const RATING_SPECIFIC_SELECT_ITEMS = [
  { value: "any", label: "Any rating" },
  ...RATING_SELECT_ITEMS.filter((item) => item.value !== "any").reverse(),
];

export const RATING_PRESETS = [
  { label: "Any rating", minRating: 0, maxRating: null },
  { label: "IMDb 9+", minRating: 9, maxRating: null },
  { label: "IMDb 8+", minRating: 8, maxRating: null },
  { label: "IMDb 7+", minRating: 7, maxRating: null },
  { label: "IMDb 6+", minRating: 6, maxRating: null },
] as const satisfies readonly (RatingBounds & { label: string })[];

export interface Filters {
  q: string;
  providers: number[];
  genre: number | null;
  year: YearRange;
  monetization: Monetization;
  kind: Kind;
  minRating: number;
  maxRating: number | null;
  sort: Sort;
  page: number;
}

export const DEFAULT_FILTERS: Filters = {
  q: "",
  providers: [],
  genre: null,
  year: { ...EMPTY_YEAR },
  monetization: "all",
  kind: "all",
  minRating: 0,
  maxRating: null,
  sort: "rating",
  page: 1,
};

export const SORT_LABELS: Record<Sort, string> = {
  rating: "Best rated",
  year: "Newest",
  popularity: "Popular",
  title: "A to Z",
};

export const MONETIZATION_LABELS: Record<Monetization, string> = {
  all: "Any access",
  flatrate: "Stream",
  rent: "Rent",
  buy: "Buy",
};

const oneOf = <T extends string>(
  values: readonly T[],
  value: string | null,
  fallback: T,
): T => (values.includes(value as T) ? (value as T) : fallback);

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const numberList = (value: string | null): number[] => {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ].slice(0, 20);
};

const yearOrNull = (value: string | null): number | null => {
  if (value === null || value.trim() === "") return null;
  const year = Number(value);
  return Number.isInteger(year) && year >= YEAR_MIN && year <= YEAR_MAX
    ? year
    : null;
};

const ratingOrNull = (value: string | null): number | null => {
  if (value === null || value.trim() === "") return null;
  const rating = Number(value);
  if (!Number.isFinite(rating)) return null;
  const rounded = Math.round(rating * 10) / 10;
  return rounded > 0 && rounded <= 10 ? rounded : null;
};

export function parseFilters(requestUrl: string): Filters {
  const params = new URL(requestUrl).searchParams;

  const rawRating = Number(params.get("minRating"));
  const rawPage = Number(params.get("page"));
  const rawGenre = Number(params.get("genre"));
  const rawDecade = Number(params.get("decade"));

  let from = yearOrNull(params.get("from"));
  let to = yearOrNull(params.get("to"));
  const minRating = Number.isFinite(rawRating)
    ? clamp(Math.round(rawRating * 10) / 10, 0, 10)
    : 0;
  let maxRating = ratingOrNull(params.get("maxRating"));
  if (maxRating !== null && maxRating < minRating) maxRating = minRating;

  // One release range. A legacy decade becomes [start, start + 9], then
  // intersects with any legacy "from" once so old saved views keep working.
  if (DECADES.includes(rawDecade as (typeof DECADES)[number])) {
    from = from === null ? rawDecade : Math.max(from, rawDecade);
    to = to === null ? rawDecade + 9 : Math.min(to, rawDecade + 9);
  }

  return {
    q: (params.get("q") ?? "").trim().slice(0, 80),
    providers: numberList(params.get("providers") ?? params.get("provider")),
    genre: Number.isInteger(rawGenre) && rawGenre > 0 ? rawGenre : null,
    year: { from, to },
    monetization: oneOf(
      MONETIZATIONS,
      params.get("monetization"),
      DEFAULT_FILTERS.monetization,
    ),
    kind: oneOf(KINDS, params.get("kind"), DEFAULT_FILTERS.kind),
    minRating,
    maxRating,
    sort: oneOf(SORTS, params.get("sort"), DEFAULT_FILTERS.sort),
    page: Number.isInteger(rawPage) ? clamp(rawPage, 1, MAX_PAGE) : 1,
  };
}

export function toSearchParams(
  filters: Filters,
  patch: Partial<Filters> = {},
): URLSearchParams {
  const next = { ...filters, ...patch };
  const params = new URLSearchParams();

  if (next.q) params.set("q", next.q);
  if (next.providers.length > 0) {
    params.set("providers", next.providers.join(","));
  }
  if (next.genre) params.set("genre", String(next.genre));
  if (next.year.from !== null) params.set("from", String(next.year.from));
  if (next.year.to !== null) params.set("to", String(next.year.to));
  if (next.monetization !== "all") {
    params.set("monetization", next.monetization);
  }
  if (next.kind !== "all") params.set("kind", next.kind);
  if (next.minRating > 0) params.set("minRating", String(next.minRating));
  if (next.maxRating !== null) {
    params.set("maxRating", String(next.maxRating));
  }
  if (next.sort !== "rating") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));

  return params;
}

export function yearRangeActive(year: YearRange): boolean {
  return year.from !== null || year.to !== null;
}

// Sort and search are view state, not filters. Kind is a scope control that
// Clear filters preserves, so it is not counted or chipped either.
export function activeFilterCount(filters: Filters): number {
  return [
    filters.providers.length > 0,
    filters.genre !== null,
    yearRangeActive(filters.year),
    filters.monetization !== "all",
    ratingRangeActive(filters),
  ].filter(Boolean).length;
}

export function hasActiveFilters(filters: Filters): boolean {
  return activeFilterCount(filters) > 0;
}

export function clearFilters(filters: Filters): Filters {
  return {
    ...filters,
    providers: [],
    genre: null,
    year: { ...EMPTY_YEAR },
    monetization: "all",
    minRating: 0,
    maxRating: null,
    page: 1,
  };
}

export function ratingRangeActive(bounds: RatingBounds): boolean {
  return bounds.minRating > 0 || bounds.maxRating !== null;
}

export function ratingRangeLabel(bounds: RatingBounds): string | null {
  const { minRating, maxRating } = bounds;
  if (!ratingRangeActive(bounds)) return null;
  if (maxRating === null) return "IMDb " + formatRating(minRating) + "+";
  if (minRating === 0) return "IMDb up to " + formatRating(maxRating);
  if (minRating === maxRating) return "IMDb " + formatRating(minRating);
  return "IMDb " + formatRating(minRating) + "-" + formatRating(maxRating);
}

export function matchingYearPreset(year: YearRange) {
  return YEAR_PRESETS.find(
    (preset) => preset.range.from === year.from && preset.range.to === year.to,
  );
}

export type FilterMode = "presets" | "specific" | "range";

// One section shows one mode. Presets win before the shape test because a
// decade is a range of years, not a custom one.
export function yearFilterMode(year: YearRange): FilterMode {
  if (matchingYearPreset(year)) return "presets";
  if (year.from !== null && year.from === year.to) return "specific";
  return "range";
}

export function ratingFilterMode(bounds: RatingBounds): FilterMode {
  if (!ratingRangeActive(bounds)) return "presets";
  const preset = RATING_PRESETS.some(
    (item) =>
      item.minRating === bounds.minRating &&
      item.maxRating === bounds.maxRating,
  );
  if (preset) return "presets";
  if (bounds.maxRating !== null && bounds.minRating === bounds.maxRating) {
    return "specific";
  }
  return "range";
}

export function yearTriggerLabel(year: YearRange): string {
  if (!yearRangeActive(year)) return "Released";

  const preset = matchingYearPreset(year);
  if (preset) return preset.label;

  if (year.from !== null && year.to !== null) {
    return year.from === year.to
      ? String(year.from)
      : year.from + "-" + year.to;
  }
  if (year.from !== null) return year.from + "-now";
  if (year.to !== null) return "before " + (year.to + 1);
  return "Released";
}

export function yearRangeLabel(year: YearRange): string | null {
  if (!yearRangeActive(year)) return null;
  if (year.from !== null && year.to !== null) {
    return year.from === year.to
      ? "Released " + year.from
      : "Released " + year.from + "-" + year.to;
  }
  if (year.from !== null) return "Released " + year.from + "-now";
  if (year.to !== null) return "Released before " + (year.to + 1);
  return null;
}
