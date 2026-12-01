// Curated TMDB extras for future enrichment. The raw payload stays out of D1:
// this module keeps only the fields a later feature can read, drops empty
// values, and caps image lists so one title cannot dominate storage.

export interface TmdbImage {
  file_path?: string | null;
  iso_639_1?: string | null;
  width?: number;
  height?: number;
  vote_average?: number;
}

export interface TmdbVideo {
  key?: string;
  site?: string;
  type?: string;
  name?: string;
  official?: boolean;
  iso_639_1?: string | null;
  published_at?: string;
}

export interface TmdbExternalIds {
  imdb_id?: string | null;
  tvdb_id?: number | null;
  facebook_id?: string | null;
  instagram_id?: string | null;
  twitter_id?: string | null;
  wikidata_id?: string | null;
}

export interface TmdbAlternativeTitle {
  iso_3166_1?: string;
  title?: string;
  type?: string;
}

export interface TmdbReleaseDate {
  type?: number;
  release_date?: string;
  certification?: string;
  note?: string;
}

export interface TmdbReleaseRegion {
  iso_3166_1?: string;
  release_dates?: TmdbReleaseDate[];
}

export interface TmdbProvider {
  provider_id?: number;
  provider_name?: string;
  logo_path?: string | null;
  display_priority?: number;
}

export interface TmdbWatch {
  link?: string;
  flatrate?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
  ads?: TmdbProvider[];
  free?: TmdbProvider[];
}

export interface TmdbExtraDetail {
  tagline?: string | null;
  status?: string;
  homepage?: string | null;
  original_language?: string;
  budget?: number;
  revenue?: number;
  belongs_to_collection?: {
    id?: number;
    name?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
  } | null;
  production_companies?: {
    id?: number;
    name?: string;
    logo_path?: string | null;
    origin_country?: string;
  }[];
  production_countries?: { iso_3166_1?: string; name?: string }[];
  spoken_languages?: {
    iso_639_1?: string;
    name?: string;
    english_name?: string;
  }[];
  keywords?: {
    keywords?: { id?: number; name?: string }[];
    results?: { id?: number; name?: string }[];
  };
  external_ids?: TmdbExternalIds;
  videos?: { results?: TmdbVideo[] };
  images?: {
    posters?: TmdbImage[];
    backdrops?: TmdbImage[];
    logos?: TmdbImage[];
  };
  alternative_titles?: {
    titles?: TmdbAlternativeTitle[];
    results?: TmdbAlternativeTitle[];
  };
  release_dates?: { results?: TmdbReleaseRegion[] };
  "watch/providers"?: { results?: Record<string, TmdbWatch> };
  number_of_seasons?: number;
  number_of_episodes?: number;
  in_production?: boolean;
  first_air_date?: string;
  last_air_date?: string;
  networks?: {
    id?: number;
    name?: string;
    logo_path?: string | null;
    origin_country?: string;
  }[];
  episode_run_time?: number[];
  origin_country?: string[];
}

type JsonObject = Record<string, unknown>;

// Poster, backdrop, and logo lists run past 100 entries on popular titles.
// Ten each keeps the card art a later UI would pick without storing the tail.
const IMAGE_LIMIT = 10;

const MONETIZATIONS = ["flatrate", "rent", "buy", "ads", "free"] as const;

const text = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const number = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const positive = (value: number | null | undefined): number | null => {
  const parsed = number(value);
  return parsed !== null && parsed > 0 ? parsed : null;
};

const list = <T>(value: T[] | null | undefined): T[] =>
  Array.isArray(value) ? value : [];

const compact = (entries: [string, unknown][]): JsonObject => {
  const result: JsonObject = {};
  for (const [key, value] of entries) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if (typeof value === "object" && Object.keys(value).length === 0) continue;
    result[key] = value;
  }
  return result;
};

const images = (items: TmdbImage[] | undefined): JsonObject[] =>
  list(items)
    .filter((image) => text(image.file_path))
    .slice(0, IMAGE_LIMIT)
    .map((image) =>
      compact([
        ["filePath", text(image.file_path)],
        ["language", text(image.iso_639_1)],
        ["width", number(image.width)],
        ["height", number(image.height)],
        ["voteAverage", number(image.vote_average)],
      ]),
    );

// One compact JSON document per title. Absent and empty fields stay out so the
// row stays readable and a thousand titles cannot bloat the database.
export function buildTitleExtra(
  kind: "movie" | "series",
  detail: TmdbExtraDetail,
): string | null {
  const extra: JsonObject = {};
  const put = (key: string, value: unknown) => {
    if (value !== null && value !== undefined) extra[key] = value;
  };

  put("tagline", text(detail.tagline));
  put("status", text(detail.status));
  put("homepage", text(detail.homepage));
  put("originalLanguage", text(detail.original_language));
  // TMDB reports 0 when a movie's amount is unknown.
  put("budget", positive(detail.budget));
  put("revenue", positive(detail.revenue));

  const collection = detail.belongs_to_collection;
  if (collection && number(collection.id) !== null && text(collection.name)) {
    extra.belongsToCollection = compact([
      ["id", number(collection.id)],
      ["name", text(collection.name)],
      ["posterPath", text(collection.poster_path)],
      ["backdropPath", text(collection.backdrop_path)],
    ]);
  }

  const companies = list(detail.production_companies)
    .filter(
      (company) => number(company.id) !== null && text(company.name) !== null,
    )
    .map((company) =>
      compact([
        ["id", number(company.id)],
        ["name", text(company.name)],
        ["logoPath", text(company.logo_path)],
        ["originCountry", text(company.origin_country)],
      ]),
    );
  if (companies.length > 0) extra.productionCompanies = companies;

  const countries = list(detail.production_countries)
    .filter((country) => text(country.iso_3166_1) !== null)
    .map((country) =>
      compact([
        ["code", text(country.iso_3166_1)],
        ["name", text(country.name)],
      ]),
    );
  if (countries.length > 0) extra.productionCountries = countries;

  const languages = list(detail.spoken_languages)
    .filter((language) => text(language.iso_639_1) !== null)
    .map((language) =>
      compact([
        ["code", text(language.iso_639_1)],
        ["name", text(language.name)],
        ["englishName", text(language.english_name)],
      ]),
    );
  if (languages.length > 0) extra.spokenLanguages = languages;

  const keywords = list(detail.keywords?.keywords ?? detail.keywords?.results)
    .filter(
      (keyword) => number(keyword.id) !== null && text(keyword.name) !== null,
    )
    .map((keyword) =>
      compact([
        ["id", number(keyword.id)],
        ["name", text(keyword.name)],
      ]),
    );
  if (keywords.length > 0) extra.keywords = keywords;

  const ids = detail.external_ids;
  const externalIds = compact([
    ["imdb", text(ids?.imdb_id)],
    ["tvdb", positive(ids?.tvdb_id)],
    ["facebook", text(ids?.facebook_id)],
    ["instagram", text(ids?.instagram_id)],
    ["twitter", text(ids?.twitter_id)],
    ["wikidata", text(ids?.wikidata_id)],
  ]);
  if (Object.keys(externalIds).length > 0) extra.externalIds = externalIds;

  const videos = list(detail.videos?.results)
    .filter((video) => text(video.key) !== null)
    .map((video) =>
      compact([
        ["key", text(video.key)],
        ["site", text(video.site)],
        ["type", text(video.type)],
        ["name", text(video.name)],
        [
          "official",
          typeof video.official === "boolean" ? video.official : null,
        ],
        ["language", text(video.iso_639_1)],
        ["publishedAt", text(video.published_at)],
      ]),
    );
  if (videos.length > 0) extra.videos = videos;

  const imageSet = compact([
    ["posters", images(detail.images?.posters)],
    ["backdrops", images(detail.images?.backdrops)],
    ["logos", images(detail.images?.logos)],
  ]);
  if (Object.keys(imageSet).length > 0) extra.images = imageSet;

  const alternativeTitles = list(
    detail.alternative_titles?.titles ?? detail.alternative_titles?.results,
  )
    .filter((alternative) => text(alternative.title) !== null)
    .map((alternative) =>
      compact([
        ["country", text(alternative.iso_3166_1)],
        ["title", text(alternative.title)],
        ["type", text(alternative.type)],
      ]),
    );
  if (alternativeTitles.length > 0) {
    extra.alternativeTitles = alternativeTitles;
  }

  const releaseDates: JsonObject[] = [];
  for (const region of list(detail.release_dates?.results)) {
    const code = text(region.iso_3166_1);
    for (const release of list(region.release_dates)) {
      const date = text(release.release_date)?.slice(0, 10) ?? null;
      const certification = text(release.certification);
      const note = text(release.note);
      if (!date && !certification && !note) continue;
      releaseDates.push(
        compact([
          ["region", code],
          ["type", number(release.type)],
          ["date", date],
          ["certification", certification],
          ["note", note],
        ]),
      );
    }
  }
  if (releaseDates.length > 0) extra.releaseDates = releaseDates;

  const watchProviders: JsonObject = {};
  for (const [code, watch] of Object.entries(
    detail["watch/providers"]?.results ?? {},
  )) {
    if (!watch) continue;
    const groups: JsonObject = {};
    for (const monetization of MONETIZATIONS) {
      const providerIds = [
        ...new Set(
          list(watch[monetization])
            .map((provider) => number(provider.provider_id))
            .filter((id): id is number => id !== null),
        ),
      ];
      if (providerIds.length > 0) groups[monetization] = providerIds;
    }
    const link = text(watch.link);
    if (Object.keys(groups).length === 0 && !link) continue;
    watchProviders[code] = link ? { link, ...groups } : groups;
  }
  if (Object.keys(watchProviders).length > 0) {
    extra.watchProviders = watchProviders;
  }

  if (kind === "series") {
    put("numberOfSeasons", number(detail.number_of_seasons));
    put("numberOfEpisodes", number(detail.number_of_episodes));
    put(
      "inProduction",
      typeof detail.in_production === "boolean" ? detail.in_production : null,
    );
    put("firstAirDate", text(detail.first_air_date));
    put("lastAirDate", text(detail.last_air_date));

    const networks = list(detail.networks)
      .filter(
        (network) => number(network.id) !== null && text(network.name) !== null,
      )
      .map((network) =>
        compact([
          ["id", number(network.id)],
          ["name", text(network.name)],
          ["logoPath", text(network.logo_path)],
          ["originCountry", text(network.origin_country)],
        ]),
      );
    if (networks.length > 0) extra.networks = networks;

    const runtimes = list(detail.episode_run_time).filter(
      (runtime) => number(runtime) !== null,
    );
    if (runtimes.length > 0) extra.episodeRunTime = runtimes;

    const origins = list(detail.origin_country)
      .map((country) => text(country))
      .filter((country): country is string => country !== null);
    if (origins.length > 0) extra.originCountry = origins;
  }

  return Object.keys(extra).length > 0 ? JSON.stringify(extra) : null;
}
