import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  creditStatements,
  toTitleCredits,
  type TitleCredit,
  type TmdbCreditDetail,
} from "./lib/credits";
import { d1Apply, d1Query } from "./lib/d1";
import { buildTitleExtra } from "./lib/extras";
import { justwatchLinks } from "./lib/justwatch";
import { isFallbackOfferLink } from "../app/lib/offer-link";

type Kind = "movie" | "series";
type Monetization = "flatrate" | "rent" | "buy" | "ads" | "free";
type ProviderMode = "default" | "auto" | "explicit";

interface Provider {
  id: number;
  name: string;
  logoPath: string | null;
  priority: number;
}

interface Offer {
  provider: Provider;
  monetization: Monetization;
  link: string | null;
}

interface Rating {
  source: "imdb" | "rt" | "metacritic" | "tmdb";
  score: number;
  scale: number;
  votes: number | null;
  url: string | null;
}

interface Title {
  id: string;
  tmdbId: number;
  kind: Kind;
  imdbId: string | null;
  name: string;
  originalName: string | null;
  searchTitle: string;
  year: number | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  runtime: number | null;
  tmdbVote: number | null;
  tmdbVotes: number | null;
  popularity: number;
  releaseDate: string | null;
  releaseType: number | null;
  genres: { id: number; name: string }[];
  credits: TitleCredit[];
  offers: Offer[];
  ratings: Rating[];
  extra: string | null;
}

interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}

interface TmdbWatch {
  link?: string;
  flatrate?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
  ads?: TmdbProvider[];
  free?: TmdbProvider[];
}

interface TmdbTranslation {
  iso_639_1: string;
  iso_3166_1: string;
  data?: { overview?: string; title?: string; name?: string };
}

interface TmdbDetail {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  runtime?: number | null;
  episode_run_time?: number[];
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genres?: { id: number; name: string }[];
  external_ids?: { imdb_id?: string | null };
  credits?: TmdbCreditDetail["credits"];
  created_by?: TmdbCreditDetail["created_by"];
  translations?: { translations?: TmdbTranslation[] };
  release_dates?: {
    results?: {
      iso_3166_1: string;
      release_dates?: { type?: number; release_date?: string }[];
    }[];
  };
  "watch/providers"?: { results?: Record<string, TmdbWatch> };
}

interface DiscoverItem {
  id: number;
  popularity?: number;
}

interface DiscoverPage {
  page: number;
  total_pages: number;
  results: DiscoverItem[];
}

interface TmdbFindResponse {
  movie_results?: { id: number }[];
  tv_results?: { id: number }[];
}

interface OmdbResponse {
  Response: "True" | "False";
  Error?: string;
  Ratings?: { Source: string; Value: string }[];
}

interface ImdbRating {
  rating: number;
  votes: number;
}

const MONETIZATIONS: Monetization[] = [
  "flatrate",
  "rent",
  "buy",
  "ads",
  "free",
];

const DEFAULT_PROVIDERS = [
  8, 119, 337, 76, 1773, 1899, 1944, 493, 426, 35, 2, 350, 423, 300, 11, 283,
  497,
];

const EXCLUDED_PROVIDERS = new Set([175, 1825, 1968, 2791]);
const TMDB_BASE = "https://api.themoviedb.org/3";
const IMDB_RATINGS_URL = "https://datasets.imdbws.com/title.ratings.tsv.gz";

const args = new Map<string, string>();
const repeatedArgs = new Map<string, string[]>();
for (const raw of process.argv.slice(2)) {
  if (raw === "--" || !raw.startsWith("--")) continue;
  const [name, value = "true"] = raw.replace(/^--/, "").split("=");
  args.set(name, value);
  const values = repeatedArgs.get(name);
  if (values) values.push(value);
  else repeatedArgs.set(name, [value]);
}

function numberArg(name: string, fallback: number): number {
  const raw = args.get(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

// Repeatable options also accept a comma-separated list in one value.
function listArg(name: string): string[] {
  return [
    ...new Set(
      (repeatedArgs.get(name) ?? [])
        .flatMap((value) => value.split(","))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

function parseRegions(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
}

const existingMode = args.has("existing");
const importMode = args.has("import");
const importImdbIds = listArg("imdb-id");
const importTmdbIds = listArg("tmdb-id");
const region = args.get("region") ?? process.env.REGION ?? "SE";
const language = args.get("language") ?? "en-US";
const pages = numberArg("pages", 10);
const limit = numberArg(
  "limit",
  existingMode ? Number.POSITIVE_INFINITY : 5000,
);
const omdbLimit = numberArg("omdb-limit", existingMode ? 900 : 200);
const maxPriority = numberArg("max-priority", 20);
const chunkBytes = numberArg(
  "chunk-bytes",
  existingMode ? 1_500_000 : 4_000_000,
);
const out =
  args.get("out") ??
  (existingMode
    ? "db/generated/refresh"
    : importMode
      ? "db/generated/import"
      : "db/generated/ingest");
const dryRun = args.get("dry-run") === "true";
const useImdb = args.get("no-imdb") !== "true";
const useJustWatch = args.get("no-justwatch") !== "true";
const justwatchDelay = numberArg("justwatch-delay", 100);
const imdbCache = args.get("imdb-cache") ?? ".cache/imdb-ratings.tsv.gz";
const includeUpcoming = args.get("no-upcoming") !== "true";
const upcomingDays = numberArg("upcoming-days", 90);
const upcomingPages = numberArg("upcoming-pages", 3);
const upcomingLimit = numberArg("upcoming-limit", 40);

// Refresh mode. Reads the catalogue back from D1, fetches one TMDB detail per
// title, and rewrites every row the normal ingest writes. It never discovers
// new titles, so it cannot grow the catalogue.
const local = args.has("local");
const persistTo = args.get("persist-to");
const offset = Math.max(0, Math.floor(numberArg("offset", 0)));
const maxAgeDays = Math.max(0, numberArg("max-age-days", 0));
const refreshConcurrency = Math.max(
  1,
  Math.min(8, Math.round(numberArg("concurrency", 4))),
);
const refreshDelay = Math.max(0, numberArg("delay", 100));
const chunkTitles = Math.max(1, Math.floor(numberArg("chunk-titles", 200)));
const allRatings = args.has("all-ratings");
const noOmdb = args.has("no-omdb");
const refreshJustWatch = args.has("justwatch");
const resume = args.has("resume");
const refreshRegions = parseRegions(
  args.get("regions") ??
    process.env.REGIONS ??
    (args.has("region") ? region : "SE,DK,FI,NO,IS"),
);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const providerArg = args.get("providers");
const providerMode: ProviderMode =
  providerArg === undefined
    ? "default"
    : providerArg === "auto"
      ? "auto"
      : "explicit";
const explicitProviders = (
  providerMode === "explicit" && providerArg ? providerArg.split(",") : []
)
  .map(Number)
  .filter((id) => Number.isInteger(id) && id > 0);
const extraExcluded = new Set(
  (args.get("exclude-providers") ?? "")
    .split(",")
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0),
);

const tmdbKey = process.env.TMDB_API_KEY ?? process.env.TMDB_READ_TOKEN;
const omdbToken = process.env.OMDB_API_KEY ?? "";

if (!tmdbKey) {
  console.error("Set TMDB_API_KEY or TMDB_READ_TOKEN.");
  process.exit(1);
}

const key = tmdbKey;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const log = (message: string) => console.error(message);

const sqlString = (value: string | null | undefined) =>
  value === null || value === undefined
    ? "NULL"
    : "'" + value.replace(/'/g, "''") + "'";

const sqlNumber = (value: number | null | undefined) =>
  value === null || value === undefined || Number.isNaN(value)
    ? "NULL"
    : String(value);

const nonEmpty = (value: string | null | undefined) =>
  value?.trim() || undefined;

class SqlWriter {
  private buffer: string[] = [];
  private bytes = 0;
  private index = 0;
  private files: string[] = [];
  statements = 0;

  constructor(
    private prefix: string,
    private maxBytes: number,
    private skip: boolean,
  ) {}

  add(statement: string) {
    this.statements += 1;
    if (this.skip) return;
    this.buffer.push(statement);
    this.bytes += statement.length + 1;
    if (this.bytes >= this.maxBytes) this.flush();
  }

  private flush() {
    if (this.buffer.length === 0) return;
    const index = String(this.index + 1).padStart(3, "0");
    const path = this.prefix + ".part-" + index + ".sql";
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, this.buffer.join("\n") + "\n");
    this.files.push(path);
    this.index += 1;
    this.buffer = [];
    this.bytes = 0;
  }

  finish(): string[] {
    this.flush();
    return this.files;
  }
}

async function tmdb<T>(
  path: string,
  params: Record<string, string | number> = {},
): Promise<T> {
  const url = new URL(TMDB_BASE + path);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, String(value));
  }
  if (!key.includes(".")) url.searchParams.set("api_key", key);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, {
      headers: key.includes(".")
        ? { Authorization: "Bearer " + key }
        : undefined,
      signal: AbortSignal.timeout(30000),
    });
    if (response.ok) return (await response.json()) as T;
    if (response.status === 429 || response.status >= 500) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    throw new Error(
      "TMDB " + response.status + " " + response.statusText + " " + url,
    );
  }

  throw new Error("TMDB retries exhausted " + url);
}

const mediaPath = (kind: Kind) => (kind === "movie" ? "movie" : "tv");

async function loadProviders(): Promise<Provider[]> {
  const [movie, tv] = await Promise.all([
    tmdb<{ results: TmdbProvider[] }>("/watch/providers/movie", {
      watch_region: region,
      language: "en-US",
    }),
    tmdb<{ results: TmdbProvider[] }>("/watch/providers/tv", {
      watch_region: region,
      language: "en-US",
    }),
  ]);

  const merged = new Map<number, Provider>();
  for (const provider of [...movie.results, ...tv.results]) {
    const current = merged.get(provider.provider_id);
    merged.set(provider.provider_id, {
      id: provider.provider_id,
      name: provider.provider_name,
      logoPath: provider.logo_path,
      priority: Math.min(
        current?.priority ?? provider.display_priority,
        provider.display_priority,
      ),
    });
  }

  return [...merged.values()];
}

async function resolveProviders(): Promise<Provider[]> {
  const all = await loadProviders();
  const isAllowed = (provider: Provider) =>
    !EXCLUDED_PROVIDERS.has(provider.id) && !extraExcluded.has(provider.id);

  if (providerMode === "auto") {
    return all
      .filter(
        (provider) => provider.priority <= maxPriority && isAllowed(provider),
      )
      .sort((a, b) => a.priority - b.priority);
  }

  const ids =
    providerMode === "explicit" ? explicitProviders : DEFAULT_PROVIDERS;
  return ids
    .map((id) => all.find((provider) => provider.id === id))
    .filter((provider): provider is Provider => provider !== undefined);
}

async function discover(kind: Kind, providerId: number, page: number) {
  return tmdb<DiscoverPage>("/discover/" + mediaPath(kind), {
    language,
    watch_region: region,
    with_watch_providers: providerId,
    with_watch_monetization_types: "flatrate|rent|buy",
    sort_by: "popularity.desc",
    include_adult: "false",
    page,
  });
}

async function titleDetail(kind: Kind, id: number) {
  return tmdb<TmdbDetail>("/" + mediaPath(kind) + "/" + id, {
    language,
    append_to_response:
      "external_ids,watch/providers,translations,release_dates,credits,keywords,videos,images,alternative_titles",
  });
}

// The regional digital date is the first signal that an unreleased title will
// reach the rent/buy services this board tracks. Theatrical dates stay out
// until a cinema pass exists.
function digitalRelease(
  detail: TmdbDetail,
  releaseRegion = region,
): { date: string; type: number } | null {
  const releases =
    detail.release_dates?.results?.find(
      (entry) => entry.iso_3166_1 === releaseRegion,
    )?.release_dates ?? [];
  const date = releases
    .filter((entry) => entry.type === 4 && entry.release_date)
    .map((entry) => entry.release_date!.slice(0, 10))
    .sort()[0];

  return date ? { date, type: 4 } : null;
}

function toTitle(
  kind: Kind,
  detail: TmdbDetail,
  fallbackPopularity: number,
  titleRegion = region,
  extra?: string | null,
): Title {
  const watch = detail["watch/providers"]?.results?.[titleRegion];
  // TMDB omits the regional watch link for some titles, and the JustWatch
  // scrape can miss a provider. Always keep a page to open.
  const watchLink =
    watch?.link ??
    `https://www.themoviedb.org/${mediaPath(kind)}/${detail.id}/watch?locale=${titleRegion}`;
  const offers: Offer[] = [];

  for (const monetization of MONETIZATIONS) {
    for (const provider of watch?.[monetization] ?? []) {
      // JustWatch TV Beta is a directory, not a service. It is excluded from
      // discovery and must not leak into offers.
      if (provider.provider_id === 2791) continue;
      offers.push({
        provider: {
          id: provider.provider_id,
          name: provider.provider_name,
          logoPath: provider.logo_path,
          priority: provider.display_priority,
        },
        monetization,
        link: watchLink,
      });
    }
  }

  const releaseDate =
    kind === "movie" ? detail.release_date : detail.first_air_date;
  const parsedYear = Number.parseInt(releaseDate?.slice(0, 4) ?? "", 10);
  const digital = kind === "movie" ? digitalRelease(detail, titleRegion) : null;
  const runtime =
    kind === "movie"
      ? (detail.runtime ?? null)
      : (detail.episode_run_time?.[0] ?? null);
  const translations = detail.translations?.translations ?? [];
  const english =
    translations.find(
      (item) => item.iso_639_1 === "en" && item.iso_3166_1 === "US",
    ) ?? translations.find((item) => item.iso_639_1 === "en");
  const overview = english?.data?.overview?.trim() || detail.overview || null;
  const name = (kind === "movie" ? detail.title : detail.name) ?? "Untitled";
  const originalName =
    (kind === "movie" ? detail.original_title : detail.original_name) ?? null;
  const searchTitle =
    nonEmpty(english?.data?.title) ??
    nonEmpty(english?.data?.name) ??
    nonEmpty(originalName) ??
    nonEmpty(name) ??
    "Untitled";
  const credits = toTitleCredits(kind, detail);

  return {
    id: "tmdb:" + kind + ":" + detail.id,
    tmdbId: detail.id,
    kind,
    imdbId: detail.external_ids?.imdb_id ?? null,
    name,
    originalName,
    searchTitle,
    year: Number.isInteger(parsedYear) ? parsedYear : null,
    overview,
    posterPath: detail.poster_path ?? null,
    backdropPath: detail.backdrop_path ?? null,
    runtime,
    tmdbVote: detail.vote_average ?? null,
    tmdbVotes: detail.vote_count ?? null,
    popularity: detail.popularity ?? fallbackPopularity,
    releaseDate: digital?.date ?? null,
    releaseType: digital?.type ?? null,
    genres: detail.genres ?? [],
    credits,
    offers,
    ratings: [],
    extra: extra === undefined ? buildTitleExtra(kind, detail) : extra,
  } satisfies Title;
}

async function loadImdbRatings(): Promise<Map<string, ImdbRating>> {
  mkdirSync(dirname(imdbCache), { recursive: true });
  const cached =
    existsSync(imdbCache) &&
    Date.now() - statSync(imdbCache).mtimeMs < 24 * 60 * 60 * 1000;

  if (!cached) {
    log("downloading IMDb ratings dataset");
    const response = await fetch(IMDB_RATINGS_URL, {
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) {
      if (!existsSync(imdbCache)) {
        throw new Error("IMDb ratings download failed: " + response.status);
      }
      log("IMDb download failed, using cached file");
    } else {
      writeFileSync(imdbCache, Buffer.from(await response.arrayBuffer()));
    }
  }

  const ratings = new Map<string, ImdbRating>();
  const lines = createInterface({
    input: createReadStream(imdbCache).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  let header = true;

  for await (const line of lines) {
    if (header) {
      header = false;
      continue;
    }
    const [tconst, rating, votes] = line.split("\t");
    const score = Number.parseFloat(rating);
    const count = Number.parseInt(votes, 10);
    if (tconst && Number.isFinite(score)) {
      ratings.set(tconst, {
        rating: score,
        votes: Number.isFinite(count) ? count : 0,
      });
    }
  }

  return ratings;
}

async function omdb(imdbId: string) {
  if (!omdbToken) return null;

  const url = new URL("https://www.omdbapi.com/");
  url.searchParams.set("apikey", omdbToken);
  url.searchParams.set("i", imdbId);

  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) return null;

  const body = (await response.json()) as OmdbResponse;
  if (body.Response === "False") {
    const error = (body.Error ?? "request failed").toLowerCase();
    // A quota error ends the quota for everyone until UTC midnight. Stop
    // calling so a run does not spend its whole budget on rejected requests.
    if (error.includes("invalid api key") || error.includes("request limit")) {
      throw new Error("OMDb: " + (body.Error ?? "request failed"));
    }
    return null;
  }

  const result: { rt?: number; mc?: number } = {};
  for (const rating of body.Ratings ?? []) {
    const score = Number.parseFloat(rating.Value.replace("%", ""));
    if (!Number.isFinite(score)) continue;
    if (rating.Source === "Rotten Tomatoes") result.rt = score;
    if (rating.Source === "Metacritic") result.mc = score;
  }
  return result;
}

function addBaseRatings(title: Title, imdb: Map<string, ImdbRating>) {
  if (title.imdbId && imdb.has(title.imdbId)) {
    const rating = imdb.get(title.imdbId)!;
    title.ratings.push({
      source: "imdb",
      score: rating.rating,
      scale: 10,
      votes: rating.votes,
      url: "https://www.imdb.com/title/" + title.imdbId + "/",
    });
  }

  if (title.tmdbVote !== null) {
    title.ratings.push({
      source: "tmdb",
      score: title.tmdbVote,
      scale: 10,
      votes: title.tmdbVotes,
      url: null,
    });
  }
}

function addOmdbRatings(
  title: Title,
  scores: { rt?: number; mc?: number } | null,
) {
  if (scores?.rt !== undefined) {
    title.ratings.push({
      source: "rt",
      score: scores.rt,
      scale: 100,
      votes: null,
      url: null,
    });
  }
  if (scores?.mc !== undefined) {
    title.ratings.push({
      source: "metacritic",
      score: scores.mc,
      scale: 100,
      votes: null,
      url: null,
    });
  }
}

function providerStatement(provider: Provider) {
  const values = [
    sqlNumber(provider.id),
    sqlString(provider.name),
    sqlString(provider.logoPath),
    sqlNumber(provider.priority),
  ].join(", ");
  return `INSERT INTO provider (id, name, logo_path, display_priority) VALUES (${values}) ON CONFLICT(id) DO UPDATE SET name=excluded.name, logo_path=excluded.logo_path, display_priority=excluded.display_priority;`;
}

interface SqlSink {
  add(statement: string): void;
}

function writeTitle(
  writer: SqlSink,
  title: Title,
  timestamp: number,
  options: {
    preserveOffers?: boolean;
    offersByRegion?: { region: string; offers: Offer[] }[];
  } = {},
) {
  const id = sqlString(title.id);

  const values = [
    id,
    sqlNumber(title.tmdbId),
    sqlString(title.kind),
    sqlString(title.imdbId),
    sqlString(title.name),
    sqlString(title.originalName),
    sqlNumber(title.year),
    sqlString(title.overview),
    sqlString(title.posterPath),
    sqlString(title.backdropPath),
    sqlNumber(title.runtime),
    sqlNumber(title.tmdbVote),
    sqlNumber(title.tmdbVotes),
    sqlNumber(title.popularity),
    sqlString(title.releaseDate),
    sqlNumber(title.releaseType),
    sqlNumber(timestamp),
  ].join(", ");

  writer.add(
    `INSERT INTO title (id, tmdb_id, kind, imdb_id, name, original_name, year, overview, poster_path, backdrop_path, runtime, tmdb_vote, tmdb_votes, popularity, release_date, release_type, updated_at) VALUES (${values})
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, original_name=excluded.original_name, year=excluded.year, overview=excluded.overview, poster_path=excluded.poster_path, backdrop_path=excluded.backdrop_path, runtime=excluded.runtime, tmdb_vote=excluded.tmdb_vote, tmdb_votes=excluded.tmdb_votes, popularity=excluded.popularity, imdb_id=excluded.imdb_id, release_date=COALESCE(excluded.release_date, title.release_date), release_type=COALESCE(excluded.release_type, title.release_type), updated_at=excluded.updated_at;`,
  );

  // One curated JSON document per title. Absent extras leave the previous row
  // alone instead of writing a null payload.
  if (title.extra) {
    writer.add(
      `INSERT INTO title_extra (title_id, data, updated_at) VALUES (${id}, ${sqlString(title.extra)}, ${sqlNumber(timestamp)}) ON CONFLICT(title_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at;`,
    );
  }

  writer.add(`DELETE FROM title_genre WHERE title_id = ${id};`);
  for (const genre of title.genres) {
    writer.add(
      `INSERT INTO genre (id, name) VALUES (${sqlNumber(genre.id)}, ${sqlString(genre.name)}) ON CONFLICT(id) DO UPDATE SET name=excluded.name;`,
    );
    writer.add(
      `INSERT OR IGNORE INTO title_genre (title_id, genre_id) VALUES (${id}, ${sqlNumber(genre.id)});`,
    );
  }

  // Credits are a full refresh per title: clear every role, write the current
  // cast, directors, or creators, and refresh the person search index.
  for (const statement of creditStatements(title.id, title.credits)) {
    writer.add(statement);
  }

  // The refresh path supplies one offer list per region. The normal path
  // supplies the single configured region. Either way a refresh clears the
  // region first, so a title that lost its availability cannot keep stale rows.
  const regionalOffers = options.offersByRegion ?? [
    { region, offers: title.offers },
  ];

  // The coming-soon pass only knows future release dates, not offers. Leave
  // existing rows untouched so a second pass cannot wipe availability.
  if (!options.preserveOffers) {
    for (const entry of regionalOffers) {
      writer.add(
        `DELETE FROM offer WHERE title_id = ${id} AND region = ${sqlString(entry.region)};`,
      );
    }
  }
  for (const entry of regionalOffers) {
    for (const offer of entry.offers) {
      writer.add(providerStatement(offer.provider));
      const values = [
        id,
        sqlNumber(offer.provider.id),
        sqlString(entry.region),
        sqlString(offer.monetization),
        sqlString(offer.link),
        sqlNumber(timestamp),
      ].join(", ");
      writer.add(
        `INSERT INTO offer (title_id, provider_id, region, monetization, link, updated_at) VALUES (${values}) ON CONFLICT(title_id, provider_id, region, monetization) DO UPDATE SET link=COALESCE(excluded.link, offer.link), updated_at=excluded.updated_at;`,
      );
    }
  }

  for (const rating of title.ratings) {
    const values = [
      id,
      sqlString(rating.source),
      sqlNumber(rating.score),
      sqlNumber(rating.scale),
      sqlNumber(rating.votes),
      sqlString(rating.url),
      sqlNumber(timestamp),
    ].join(", ");
    writer.add(
      `INSERT INTO rating (title_id, source, score, scale, votes, url, fetched_at) VALUES (${values}) ON CONFLICT(title_id, source) DO UPDATE SET score=excluded.score, scale=excluded.scale, votes=excluded.votes, url=excluded.url, fetched_at=excluded.fetched_at;`,
    );
  }

  writer.add(`DELETE FROM title_fts WHERE title_id = ${id};`);
  writer.add(
    `INSERT INTO title_fts (title_id, name, original_name, overview) VALUES (${[
      id,
      sqlString(title.name),
      sqlString(title.originalName),
      sqlString(title.overview),
    ].join(", ")});`,
  );
}

interface ExistingTitleRow {
  id: string;
  tmdb_id: number;
  kind: Kind;
  updated_at: number;
  has_rt: number;
}

interface RegionalOffers {
  region: string;
  offers: Offer[];
}

interface RefreshResult {
  row: ExistingTitleRow;
  title: Title;
  offers: RegionalOffers[];
}

interface RefreshState {
  offset?: number;
  regions?: string[];
}

class ArraySink implements SqlSink {
  statements: string[] = [];
  bytes = 0;

  add(statement: string) {
    this.statements.push(statement);
    this.bytes += statement.length + 1;
  }
}

const padPart = (value: number) => String(value).padStart(3, "0");

function readRefreshState(path: string): RefreshState | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as RefreshState;
  } catch {
    return null;
  }
}

async function runExisting() {
  if (refreshRegions.length === 0) {
    throw new Error("No regions configured for the refresh.");
  }
  const invalidRegions = refreshRegions.filter(
    (code) => !/^[A-Z]{2}$/.test(code),
  );
  if (invalidRegions.length > 0) {
    throw new Error("Invalid region codes: " + invalidRegions.join(", "));
  }

  const d1Options = { local, persistTo };
  const refreshOut = resolve(root, out);
  const dir = dirname(refreshOut);
  const prefix = basename(refreshOut);
  mkdirSync(dir, { recursive: true });

  for (const file of readdirSync(dir)) {
    if (file.startsWith(prefix + ".part-") && file.endsWith(".sql")) {
      rmSync(join(dir, file));
    }
  }

  const statePath = join(dir, prefix + ".state.json");
  const target = local ? "local" : "remote";

  if (!dryRun && !local && process.env.CONFIRM !== "1") {
    console.error("Refusing to write to the remote D1 database.");
    console.error(
      "Set CONFIRM=1 to apply, or add --dry-run to generate SQL only.",
    );
    process.exit(1);
  }

  const startedAt = Math.floor(Date.now() / 1000);
  log(
    `refresh: reading titles from ${target} D1 (regions ${refreshRegions.join(", ")})`,
  );

  const rows = await d1Query<ExistingTitleRow>(
    root,
    `SELECT id, tmdb_id, kind, updated_at,
      EXISTS(SELECT 1 FROM rating r WHERE r.title_id = title.id AND r.source = 'rt') AS has_rt
    FROM title ORDER BY id`,
    d1Options,
  );

  const cutoff =
    maxAgeDays > 0 ? startedAt - Math.floor(maxAgeDays * 86_400) : null;
  const eligible =
    cutoff === null ? rows : rows.filter((row) => row.updated_at < cutoff);
  const skippedFresh = rows.length - eligible.length;

  let start = offset;
  if (resume && !args.has("offset")) {
    const state = readRefreshState(statePath);
    const savedOffset = state?.offset;
    if (
      state &&
      typeof savedOffset === "number" &&
      Number.isFinite(savedOffset)
    ) {
      if (
        Array.isArray(state.regions) &&
        state.regions.join(",") !== refreshRegions.join(",")
      ) {
        log(
          `resume state regions ${state.regions.join(",")} differ from ${refreshRegions.join(",")}; starting at 0`,
        );
        start = 0;
      } else {
        start = Math.max(0, Math.floor(savedOffset));
        log("resuming at offset " + start);
      }
    } else {
      log("no refresh state to resume; starting at offset " + start);
    }
  }

  const window = eligible.slice(
    start,
    Number.isFinite(limit) ? start + limit : undefined,
  );

  log(
    `${eligible.length} of ${rows.length} titles eligible, ${skippedFresh} refreshed within ${maxAgeDays}d, processing ${window.length} from offset ${start}`,
  );

  if (window.length === 0) {
    log("nothing to do");
    return;
  }

  // A refresh deletes and rewrites offer rows. Keep provider links that are
  // already stored so a missing JustWatch match cannot replace one with
  // TMDB's regional watch page.
  const linkKey = (
    titleId: string,
    offerRegion: string,
    providerId: number,
    monetization: string,
  ) => titleId + "\n" + offerRegion + "\n" + providerId + "\n" + monetization;
  const windowIds = new Set(window.map((row) => row.id));
  const preservedLinks = new Map<string, string>();
  const previousLinks = await d1Query<{
    title_id: string;
    region: string;
    provider_id: number;
    monetization: string;
    link: string;
  }>(
    root,
    `SELECT title_id, region, provider_id, monetization, link FROM offer
      WHERE region IN (${refreshRegions.map((item) => sqlString(item)).join(", ")})
        AND link IS NOT NULL
        AND link NOT LIKE '%themoviedb.org%'
        AND link NOT LIKE '%justwatch.com%'`,
    d1Options,
  );
  for (const previous of previousLinks) {
    if (!windowIds.has(previous.title_id)) continue;
    preservedLinks.set(
      linkKey(
        previous.title_id,
        previous.region,
        previous.provider_id,
        previous.monetization,
      ),
      previous.link,
    );
  }
  log("preserving " + preservedLinks.size + " provider links");

  const imdb = useImdb
    ? await loadImdbRatings()
    : new Map<string, ImdbRating>();
  if (useImdb) log("IMDb ratings loaded: " + imdb.size);

  const results: (RefreshResult | null)[] = new Array(window.length).fill(null);
  const failedIds: string[] = [];
  let next = 0;
  let done = 0;
  let failures = 0;

  const worker = async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= window.length) return;
      const row = window[index];
      try {
        const detail = await titleDetail(row.kind, row.tmdb_id);
        // A 200 without the appended blocks would wipe stored rows, so treat
        // it as a failed fetch and leave the title untouched.
        if (!detail["watch/providers"]?.results) {
          throw new Error("TMDB detail is missing watch/providers");
        }
        if (!detail.credits) {
          throw new Error("TMDB detail is missing credits");
        }

        const extra = buildTitleExtra(row.kind, detail);
        const regional = refreshRegions.map((titleRegion) =>
          toTitle(row.kind, detail, 0, titleRegion, extra),
        );
        const title = regional[0];
        addBaseRatings(title, imdb);
        results[index] = {
          row,
          title,
          offers: refreshRegions.map((titleRegion, titleIndex) => {
            const regionalOffers = regional[titleIndex].offers;
            for (const offer of regionalOffers) {
              if (offer.link && !isFallbackOfferLink(offer.link)) continue;
              const preserved = preservedLinks.get(
                linkKey(
                  row.id,
                  titleRegion,
                  offer.provider.id,
                  offer.monetization,
                ),
              );
              if (preserved) offer.link = preserved;
            }
            return { region: titleRegion, offers: regionalOffers };
          }),
        };
      } catch (error) {
        failures += 1;
        failedIds.push(row.id);
        log("failed " + row.id + ": " + (error as Error).message);
      }

      done += 1;
      if (done % 25 === 0 || done === window.length) {
        log(`fetched ${done}/${window.length} (${failures} failed)`);
      }
      await sleep(refreshDelay);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(refreshConcurrency, window.length) }, worker),
  );

  // OMDb is the only paid-quota source. Skip titles that already have a
  // Rotten Tomatoes score unless --all-ratings, and stop at the cap. A dry-run
  // makes no calls unless the limit is explicit, so a preview cannot burn the
  // day's quota.
  const omdbCap =
    noOmdb || !omdbToken
      ? 0
      : dryRun && !args.has("omdb-limit")
        ? 0
        : omdbLimit;
  if (dryRun && omdbCap === 0 && omdbToken && !noOmdb && omdbLimit > 0) {
    log("OMDb disabled in dry-run; pass --omdb-limit=N to preview ratings");
  }

  if (!noOmdb && !omdbToken) {
    log("OMDb key missing; Rotten Tomatoes and Metacritic are skipped");
  }

  let omdbCalls = 0;
  let omdbSkipped = 0;
  let omdbDeferred = 0;
  let omdbDisabled = false;
  for (const result of results) {
    if (!result?.title.imdbId) continue;
    if (!allRatings && result.row.has_rt) {
      omdbSkipped += 1;
      continue;
    }
    if (omdbDisabled || omdbCalls >= omdbCap) {
      omdbDeferred += 1;
      continue;
    }
    omdbCalls += 1;
    try {
      const scores = await omdb(result.title.imdbId);
      addOmdbRatings(result.title, scores);
    } catch (error) {
      log("OMDb failed " + result.row.id + ": " + (error as Error).message);
      const message = (error as Error).message.toLowerCase();
      if (
        message.includes("invalid api key") ||
        message.includes("request limit")
      ) {
        omdbDisabled = true;
        log(
          message.includes("request limit")
            ? "OMDb daily limit reached; remaining titles deferred to a later run"
            : "OMDb disabled after an invalid API key",
        );
      }
    }
    await sleep(50);
  }

  // JustWatch is optional because it is the slowest and most fragile step.
  // Offers still refresh from TMDB when it is off.
  let deepLinkCount = 0;
  let justWatchFailures = 0;
  let justWatchDisabled = !refreshJustWatch;
  if (refreshJustWatch) {
    for (const result of results) {
      if (!result) continue;
      for (const entry of result.offers) {
        if (justWatchDisabled || entry.offers.length === 0) continue;
        const deepLinks = await justwatchLinks(result.title, entry.region, {
          delayMs: justwatchDelay,
        });
        if (deepLinks === null) {
          justWatchFailures += 1;
          if (justWatchFailures >= 5) {
            justWatchDisabled = true;
            log("JustWatch disabled after 5 failures");
          }
        } else {
          for (const offer of entry.offers) {
            const deepLink =
              deepLinks.get(offer.provider.id + ":" + offer.monetization) ??
              null;
            // Keep the preserved provider link, or TMDB's watch page, when
            // the provider-specific search has no match.
            offer.link = deepLink ?? offer.link;
            if (deepLink) {
              deepLinkCount += 1;
            }
          }
        }
      }
    }
  }

  let buffer: string[] = [];
  let bufferBytes = 0;
  let bufferTitles = 0;
  let chunkIndex = 0;
  let refreshed = 0;
  let offers = 0;
  let statements = 0;
  let lastBuffered = -1;

  const writeState = (nextOffset: number) => {
    if (dryRun) return;
    try {
      writeFileSync(
        statePath,
        JSON.stringify(
          {
            offset: nextOffset,
            total: eligible.length,
            regions: refreshRegions,
            updatedAt: Math.floor(Date.now() / 1000),
          },
          null,
          2,
        ) + "\n",
      );
    } catch (error) {
      log("could not write refresh state: " + (error as Error).message);
    }
  };

  const flush = async () => {
    if (buffer.length === 0) return;
    chunkIndex += 1;
    const name = `${prefix}.part-${padPart(chunkIndex)}.sql`;
    const path = join(dir, name);
    writeFileSync(path, buffer.join("\n") + "\n");
    log(`chunk ${name} (${bufferTitles} titles, ${buffer.length} statements)`);
    if (!dryRun) {
      await d1Apply(root, path, d1Options);
      log(`applied ${name}`);
      writeState(start + lastBuffered + 1);
    }
    buffer = [];
    bufferBytes = 0;
    bufferTitles = 0;
  };

  for (const [index, result] of results.entries()) {
    if (!result) continue;

    const sink = new ArraySink();
    writeTitle(sink, result.title, startedAt, {
      offersByRegion: result.offers,
    });

    if (
      bufferTitles > 0 &&
      (bufferBytes + sink.bytes > chunkBytes || bufferTitles >= chunkTitles)
    ) {
      await flush();
    }

    buffer.push(...sink.statements);
    bufferBytes += sink.bytes;
    bufferTitles += 1;
    lastBuffered = index;
    statements += sink.statements.length;
    refreshed += 1;
    const titleOffers = result.offers.reduce(
      (count, entry) => count + entry.offers.length,
      0,
    );
    offers += titleOffers;
    log(
      `title ${index + 1}/${window.length} ${result.row.id} offers=${titleOffers}`,
    );
  }

  await flush();
  if (!dryRun && refreshed > 0) writeState(start + window.length);

  const seconds = (Date.now() / 1000 - startedAt).toFixed(1);
  log(
    `done: ${refreshed} titles, ${offers} offers, ${deepLinkCount} deep links, ${failures} failed, ${omdbCalls} OMDb calls (${omdbSkipped} already rated, ${omdbDeferred} deferred by limit), ${statements} statements, ${chunkIndex} chunks, ${seconds}s`,
  );
  if (failedIds.length > 0) {
    log("failed ids: " + failedIds.join(", "));
  }
  if (dryRun) {
    log("dry run: nothing applied; files in " + dir);
  } else {
    log(`resume with --resume (offset ${start + window.length})`);
  }

  if (refreshed === 0 && failures > 0) process.exit(1);
}

interface ImportState {
  titles?: string[];
  regions?: string[];
}

interface ImportRequest {
  kind: Kind | null;
  id: number;
  source: string;
}

interface ImportResult {
  title: Title;
  offers: RegionalOffers[];
}

function readImportState(path: string): ImportState | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as ImportState;
  } catch {
    return null;
  }
}

// /find maps an IMDb id to one TMDB movie or TV title. Movies win when TMDB
// returns both, which keeps a duplicate external id deterministic.
async function findImdbTarget(imdbId: string): Promise<{
  kind: Kind;
  id: number;
} | null> {
  const found = await tmdb<TmdbFindResponse>(
    "/find/" + encodeURIComponent(imdbId),
    { external_source: "imdb_id", language },
  );
  const movie = found.movie_results?.[0];
  if (movie && Number.isInteger(movie.id)) {
    return { kind: "movie", id: movie.id };
  }
  const tv = found.tv_results?.[0];
  if (tv && Number.isInteger(tv.id)) {
    return { kind: "series", id: tv.id };
  }
  return null;
}

// A bare TMDB id has no kind. Movie is the common case, so try it first and
// fall back to TV only on a 404.
async function detailForTmdbId(id: number) {
  try {
    return { kind: "movie" as const, detail: await titleDetail("movie", id) };
  } catch (error) {
    if (!(error as Error).message.startsWith("TMDB 404")) throw error;
  }

  try {
    return { kind: "series" as const, detail: await titleDetail("series", id) };
  } catch (error) {
    if (!(error as Error).message.startsWith("TMDB 404")) throw error;
    throw new Error("TMDB id " + id + " is neither a movie nor a series");
  }
}

// Targeted import for titles that discovery cannot reach. Resolves explicit
// IMDb or TMDB ids, fetches one detail per title, writes every requested
// region through the same toTitle/writeTitle pipeline as ingest, and applies
// idempotent chunks. It never discovers or deletes anything.
async function runImport() {
  if (!dryRun && !local && process.env.CONFIRM !== "1") {
    console.error("Refusing to write to the remote D1 database.");
    console.error(
      "Set CONFIRM=1 to apply, or add --dry-run to generate SQL only.",
    );
    process.exit(1);
  }

  if (refreshRegions.length === 0) {
    throw new Error("No regions configured for the import.");
  }
  const invalidRegions = refreshRegions.filter(
    (code) => !/^[A-Z]{2}$/.test(code),
  );
  if (invalidRegions.length > 0) {
    throw new Error("Invalid region codes: " + invalidRegions.join(", "));
  }

  const requests: ImportRequest[] = [];
  const resolveErrors: string[] = [];

  for (const raw of importImdbIds) {
    const imdbId = raw.toLowerCase();
    if (!/^tt\d+$/.test(imdbId)) {
      resolveErrors.push("Invalid IMDb id: " + raw);
      continue;
    }
    try {
      const found = await findImdbTarget(imdbId);
      if (!found) {
        resolveErrors.push("No TMDB movie or TV match for IMDb id " + imdbId);
        continue;
      }
      log("resolved " + imdbId + " to " + found.kind + ":" + found.id);
      requests.push({ kind: found.kind, id: found.id, source: imdbId });
    } catch (error) {
      resolveErrors.push(imdbId + ": " + (error as Error).message);
    }
    await sleep(40);
  }

  for (const raw of importTmdbIds) {
    // A bare id probes movie first, then series. The prefixed form keeps an
    // explicit series from colliding with a movie that shares the number.
    const prefixed = /^(movie|series|tv):(\d+)$/i.exec(raw);
    const id = Number(prefixed ? prefixed[2] : raw);
    if (!Number.isInteger(id) || id <= 0) {
      resolveErrors.push("Invalid TMDB id: " + raw);
      continue;
    }
    const kind: Kind | null = prefixed
      ? prefixed[1].toLowerCase() === "movie"
        ? "movie"
        : "series"
      : null;
    requests.push({
      kind,
      id,
      source: "tmdb:" + (kind ? kind + ":" : "") + id,
    });
  }

  if (resolveErrors.length > 0) {
    throw new Error(
      "Import failed before writing:\n" + resolveErrors.join("\n"),
    );
  }

  const fetched: {
    kind: Kind;
    detail: TmdbDetail;
    source: string;
  }[] = [];
  const fetchErrors: string[] = [];

  for (const request of requests) {
    try {
      const found = request.kind
        ? {
            kind: request.kind,
            detail: await titleDetail(request.kind, request.id),
          }
        : await detailForTmdbId(request.id);
      fetched.push({ ...found, source: request.source });
    } catch (error) {
      fetchErrors.push(request.source + ": " + (error as Error).message);
    }
    await sleep(40);
  }

  if (fetchErrors.length > 0) {
    throw new Error("Import failed before writing:\n" + fetchErrors.join("\n"));
  }

  const imdb = useImdb
    ? await loadImdbRatings()
    : new Map<string, ImdbRating>();
  if (useImdb) log("IMDb ratings loaded: " + imdb.size);

  const results: ImportResult[] = [];
  const seenTitles = new Set<string>();

  for (const item of fetched) {
    const titleKey = item.kind + ":" + item.detail.id;
    if (seenTitles.has(titleKey)) {
      log("skipping duplicate title " + titleKey);
      continue;
    }
    seenTitles.add(titleKey);

    // A 200 without the appended blocks would delete every offer or credit.
    if (!item.detail["watch/providers"]?.results) {
      throw new Error(titleKey + ": TMDB detail is missing watch/providers");
    }
    if (!item.detail.credits) {
      throw new Error(titleKey + ": TMDB detail is missing credits");
    }

    const extra = buildTitleExtra(item.kind, item.detail);
    const regional = refreshRegions.map((titleRegion) =>
      toTitle(
        item.kind,
        item.detail,
        item.detail.popularity ?? 0,
        titleRegion,
        extra,
      ),
    );
    const title = regional[0];
    addBaseRatings(title, imdb);

    results.push({
      title,
      offers: refreshRegions.map((titleRegion, index) => ({
        region: titleRegion,
        offers: regional[index].offers,
      })),
    });
  }

  if (results.length === 0) {
    throw new Error("No titles resolved for the import.");
  }

  let omdbCalls = 0;
  let omdbDisabled = noOmdb || !omdbToken;
  const omdbCap =
    noOmdb || !omdbToken
      ? 0
      : dryRun && !args.has("omdb-limit")
        ? 0
        : omdbLimit;

  if (!noOmdb && !omdbToken) {
    log("OMDb key missing; Rotten Tomatoes and Metacritic are skipped");
  }
  if (dryRun && omdbCap === 0 && omdbToken && !noOmdb && omdbLimit > 0) {
    log("OMDb disabled in dry-run; pass --omdb-limit=N to preview ratings");
  }

  for (const result of results) {
    if (!result.title.imdbId) continue;
    if (omdbDisabled || omdbCalls >= omdbCap) break;
    omdbCalls += 1;
    try {
      addOmdbRatings(result.title, await omdb(result.title.imdbId));
    } catch (error) {
      log("OMDb failed " + result.title.id + ": " + (error as Error).message);
      const message = (error as Error).message.toLowerCase();
      if (
        message.includes("invalid api key") ||
        message.includes("request limit")
      ) {
        omdbDisabled = true;
        log(
          message.includes("request limit")
            ? "OMDb daily limit reached; remaining titles skipped"
            : "OMDb disabled after an invalid API key",
        );
      }
    }
    await sleep(50);
  }

  // Targeted imports are small batches (the request consumer sends at most
  // 20 titles), so filling provider links here costs a few seconds and keeps
  // new rows out of the TMDB fallback bucket.
  let deepLinkCount = 0;
  let justWatchFailures = 0;
  let justWatchDisabled = !useJustWatch;
  if (useJustWatch) {
    for (const result of results) {
      for (const entry of result.offers) {
        if (justWatchDisabled || entry.offers.length === 0) continue;
        const deepLinks = await justwatchLinks(result.title, entry.region, {
          delayMs: justwatchDelay,
        });
        if (deepLinks === null) {
          justWatchFailures += 1;
          if (justWatchFailures >= 5) {
            justWatchDisabled = true;
            log("JustWatch disabled after 5 failures");
          }
        } else {
          for (const offer of entry.offers) {
            const deepLink =
              deepLinks.get(offer.provider.id + ":" + offer.monetization) ??
              null;
            if (deepLink) {
              offer.link = deepLink;
              deepLinkCount += 1;
            }
          }
        }
      }
    }
    log(
      "JustWatch deep links: " +
        deepLinkCount +
        " (" +
        justWatchFailures +
        " failed)",
    );
  }

  const importOut = resolve(root, out);
  const dir = dirname(importOut);
  const prefix = basename(importOut);
  mkdirSync(dir, { recursive: true });

  for (const file of readdirSync(dir)) {
    if (
      file.startsWith(prefix + ".") &&
      file.includes(".part-") &&
      file.endsWith(".sql")
    ) {
      rmSync(join(dir, file));
    }
  }

  const statePath = join(dir, prefix + ".state.json");
  const state = resume ? readImportState(statePath) : null;
  if (!resume) rmSync(statePath, { force: true });

  const completed = new Set<string>();
  if (resume) {
    if (!state) {
      log("no import state to resume; starting fresh");
    } else if (
      Array.isArray(state.regions) &&
      state.regions.join(",") !== refreshRegions.join(",")
    ) {
      log(
        "resume state regions " +
          state.regions.join(",") +
          " differ from " +
          refreshRegions.join(",") +
          "; starting fresh",
      );
    } else if (Array.isArray(state.titles)) {
      for (const id of state.titles) completed.add(id);
    }
  }

  const writeState = () => {
    if (dryRun) return;
    try {
      writeFileSync(
        statePath,
        JSON.stringify(
          {
            titles: [...completed],
            regions: refreshRegions,
            updatedAt: Math.floor(Date.now() / 1000),
          },
          null,
          2,
        ) + "\n",
      );
    } catch (error) {
      log("could not write import state: " + (error as Error).message);
    }
  };

  const d1Options = { local, persistTo };
  const target = local ? "local" : "remote";
  const startedAt = Math.floor(Date.now() / 1000);
  let imported = 0;
  let offers = 0;
  let statements = 0;
  let chunks = 0;

  for (const [index, result] of results.entries()) {
    if (completed.has(result.title.id)) {
      log("skipping " + result.title.id + " (already applied)");
      continue;
    }

    const slug = result.title.id.replace(/^tmdb:/, "").replaceAll(":", "-");
    const writer = new SqlWriter(
      join(dir, prefix + "." + slug),
      chunkBytes,
      false,
    );
    writeTitle(writer, result.title, startedAt, {
      offersByRegion: result.offers,
    });
    const titleOffers = result.offers.reduce(
      (count, entry) => count + entry.offers.length,
      0,
    );
    const files = writer.finish();

    statements += writer.statements;
    offers += titleOffers;
    chunks += files.length;
    imported += 1;

    for (const file of files) {
      if (dryRun) {
        log("wrote " + file);
        continue;
      }
      await d1Apply(root, file, d1Options);
      log("applied " + basename(file));
    }

    if (!dryRun) {
      completed.add(result.title.id);
      writeState();
    }
    log(
      "title " +
        (index + 1) +
        "/" +
        results.length +
        " " +
        result.title.id +
        " offers=" +
        titleOffers,
    );
  }

  const seconds = (Date.now() / 1000 - startedAt).toFixed(1);
  log(
    "done: " +
      imported +
      " titles, " +
      offers +
      " offers, " +
      statements +
      " statements, " +
      chunks +
      " chunks, " +
      deepLinkCount +
      " deep links, " +
      omdbCalls +
      " OMDb calls, " +
      seconds +
      "s",
  );
  if (dryRun) {
    log("dry run: nothing applied; files in " + dir);
  } else {
    log("applied to " + target + " D1");
  }
}

async function main() {
  if (importMode) {
    if (existingMode) {
      console.error("--import cannot be combined with --existing.");
      process.exit(1);
    }
    if (importImdbIds.length === 0 && importTmdbIds.length === 0) {
      console.error("--import needs at least one --imdb-id or --tmdb-id.");
      process.exit(1);
    }
    await runImport();
    return;
  }

  if (importImdbIds.length > 0 || importTmdbIds.length > 0) {
    console.error("--imdb-id and --tmdb-id require --import.");
    process.exit(1);
  }

  if (existingMode) {
    await runExisting();
    return;
  }

  const startedAt = Math.floor(Date.now() / 1000);
  const providers = await resolveProviders();

  if (providers.length === 0) {
    throw new Error("No providers resolved for region " + region);
  }

  log(
    `providers ${providers.length}: ${providers.map((provider) => provider.id + "=" + provider.name).join(", ")}`,
  );

  if (omdbToken) {
    log("checking OMDb key");
    await omdb("tt0137523");
  }

  const writer = new SqlWriter(out, chunkBytes, dryRun);
  for (const provider of providers) writer.add(providerStatement(provider));

  const found = new Map<
    string,
    { kind: Kind; id: number; popularity: number }
  >();

  for (const provider of providers) {
    for (const kind of ["movie", "series"] as const) {
      for (let page = 1; page <= pages; page += 1) {
        const result = await discover(kind, provider.id, page);
        for (const item of result.results) {
          const foundKey = kind + ":" + item.id;
          const current = found.get(foundKey);
          found.set(foundKey, {
            kind,
            id: item.id,
            popularity: Math.max(
              current?.popularity ?? 0,
              item.popularity ?? 0,
            ),
          });
        }
        log(
          `discover ${kind} provider=${provider.id} page=${page}/${Math.min(pages, result.total_pages)} +${result.results.length}`,
        );
        if (page >= result.total_pages) break;
        await sleep(50);
      }
    }
  }

  const items = [...found.values()]
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, limit);

  log("found " + found.size + " titles, selecting " + items.length);

  const imdb = useImdb
    ? await loadImdbRatings()
    : new Map<string, ImdbRating>();
  if (useImdb) log("IMDb ratings loaded: " + imdb.size);

  let failures = 0;
  let titles = 0;
  let offers = 0;
  let omdbCalls = 0;
  let omdbDisabled = false;
  let deepLinkCount = 0;
  let justWatchFailures = 0;
  let justWatchDisabled = !useJustWatch;

  // Shared by the availability and coming-soon passes.
  const enrich = async (title: Title) => {
    addBaseRatings(title, imdb);

    if (title.imdbId && omdbToken && !omdbDisabled && omdbCalls < omdbLimit) {
      omdbCalls += 1;
      try {
        addOmdbRatings(title, await omdb(title.imdbId));
      } catch (error) {
        log("OMDb failed " + title.id + ": " + (error as Error).message);
        const message = (error as Error).message.toLowerCase();
        if (
          message.includes("invalid api key") ||
          message.includes("request limit")
        ) {
          omdbDisabled = true;
          log(
            message.includes("request limit")
              ? "OMDb daily limit reached; remaining titles deferred to a later run"
              : "OMDb disabled after an invalid API key",
          );
        }
      }
      await sleep(50);
    }
  };

  for (const [index, item] of items.entries()) {
    try {
      const detail = await titleDetail(item.kind, item.id);
      const title = toTitle(item.kind, detail, item.popularity);
      await enrich(title);

      let linked = 0;
      if (!justWatchDisabled && title.offers.length > 0) {
        const deepLinks = await justwatchLinks(title, region, {
          delayMs: justwatchDelay,
        });
        if (deepLinks === null) {
          justWatchFailures += 1;
          if (justWatchFailures >= 5) {
            justWatchDisabled = true;
            log("JustWatch disabled after 5 failures");
          }
        } else {
          for (const offer of title.offers) {
            const deepLink =
              deepLinks.get(offer.provider.id + ":" + offer.monetization) ??
              null;
            // Keep TMDB's JustWatch page as a fallback when JustWatch search
            // has no provider-specific match.
            offer.link = deepLink ?? offer.link;
            if (deepLink) {
              linked += 1;
              deepLinkCount += 1;
            }
          }
        }
      }

      writeTitle(writer, title, startedAt);
      titles += 1;
      offers += title.offers.length;
      log(
        `title ${index + 1}/${items.length} ${title.id} offers=${title.offers.length} links=${linked}`,
      );
      await sleep(40);
    } catch (error) {
      failures += 1;
      console.error("failed " + item.kind + ":" + item.id, error);
    }
  }

  // Coming soon: regional digital releases inside the window. These titles
  // carry no offers yet, so they are written after availability and never
  // delete existing offer rows.
  let upcomingTitles = 0;
  if (includeUpcoming) {
    const today = new Date().toISOString().slice(0, 10);
    const until = new Date(Date.now() + upcomingDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const candidates = new Map<number, number>();

    for (let page = 1; page <= upcomingPages; page += 1) {
      const result = await tmdb<DiscoverPage>("/discover/movie", {
        language,
        region,
        with_release_type: 4,
        "release_date.gte": today,
        "release_date.lte": until,
        sort_by: "popularity.desc",
        include_adult: "false",
        page,
      });
      for (const item of result.results) {
        candidates.set(
          item.id,
          Math.max(candidates.get(item.id) ?? 0, item.popularity ?? 0),
        );
      }
      log(
        `discover upcoming page=${page}/${Math.min(upcomingPages, result.total_pages)} +${result.results.length}`,
      );
      if (page >= result.total_pages) break;
      await sleep(50);
    }

    const picks = [...candidates.entries()]
      .sort((a, b) => b[1] - a[1])
      .filter(([id]) => !found.has("movie:" + id))
      .slice(0, upcomingLimit);

    log(
      "upcoming candidates " +
        candidates.size +
        ", selecting " +
        picks.length +
        " (" +
        today +
        ".." +
        until +
        ")",
    );

    for (const [index, [tmdbId]] of picks.entries()) {
      try {
        const detail = await titleDetail("movie", tmdbId);
        const title = toTitle("movie", detail, candidates.get(tmdbId) ?? 0);
        if (title.releaseType !== 4 || title.releaseDate === null) continue;

        await enrich(title);
        writeTitle(writer, title, startedAt, { preserveOffers: true });
        upcomingTitles += 1;
        titles += 1;
        offers += title.offers.length;
        log(
          `upcoming ${index + 1}/${picks.length} ${title.id} release=${title.releaseDate} offers=${title.offers.length}`,
        );
        await sleep(40);
      } catch (error) {
        failures += 1;
        console.error("failed upcoming movie:" + tmdbId, error);
      }
    }
  }

  const finishedAt = Math.floor(Date.now() / 1000);
  writer.add(
    `INSERT INTO ingest_run (region, started_at, finished_at, titles_seen, offers_upserted, status) VALUES (${[
      sqlString(region),
      sqlNumber(startedAt),
      sqlNumber(finishedAt),
      sqlNumber(titles),
      sqlNumber(offers),
      sqlString(failures === 0 ? "ok" : "failed"),
    ].join(", ")});`,
  );

  const files = writer.finish();

  log(
    `done: ${titles} titles (${upcomingTitles} coming soon), ${offers} offers, ${deepLinkCount} deep links, ${failures} failures, ${omdbCalls} OMDb calls, ${writer.statements} statements`,
  );
  if (files.length > 0) {
    log("wrote " + files.length + " chunks to " + out + ".part-*.sql");
  }

  if (titles === 0) process.exit(1);
}

await main();
