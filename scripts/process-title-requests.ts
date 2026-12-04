// Daily consumer for missing-title requests. Resolves each queued row against
// TMDB, skips titles without a Nordic offer, batches the rest through the
// targeted import path, and records the outcome. Dry-run reads and resolves
// without writing to D1 or importing anything.
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { titleNamesMatch } from "../app/lib/title-request";
import { d1Apply, d1Query } from "./lib/d1";

type Kind = "movie" | "series";
type RequestStatus =
  "pending" | "imported" | "needs_review" | "failed" | "skipped";

interface RequestRow {
  id: string;
  request_key: string;
  query: string;
  imdb_id: string | null;
  tmdb_id: number | null;
  kind: Kind | null;
  status: RequestStatus;
  title_id: string | null;
  attempts: number;
}

interface TmdbFind {
  movie_results?: { id: number }[];
  tv_results?: { id: number }[];
}

interface TmdbSearchResult {
  id: number;
  media_type?: string;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
}

interface TmdbSearch {
  results?: TmdbSearchResult[];
}

interface TmdbWatch {
  flatrate?: unknown[];
  rent?: unknown[];
  buy?: unknown[];
  ads?: unknown[];
  free?: unknown[];
}

interface TmdbDetail {
  external_ids?: { imdb_id?: string | null };
  "watch/providers"?: { results?: Record<string, TmdbWatch> };
}

interface ResolvedTitle {
  request: RequestRow;
  kind: Kind;
  tmdbId: number;
  imdbId: string | null;
  offers: string[];
}

class NeedsReviewError extends Error {}

const REGIONS = ["SE", "DK", "FI", "NO", "IS"] as const;
const WATCH_TYPES = ["flatrate", "rent", "buy", "ads", "free"] as const;

const args = new Map<string, string>();
for (const raw of process.argv.slice(2)) {
  if (raw === "--" || !raw.startsWith("--")) continue;
  const [name, value = "true"] = raw.replace(/^--/, "").split("=");
  args.set(name, value);
}

function numberArg(name: string, fallback: number): number {
  const raw = args.get(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const local = args.has("local");
const dryRun = args.has("dry-run");
const persistTo = args.get("persist-to");
const limit = Math.max(1, Math.floor(numberArg("limit", 20)));
const d1Options = { local, persistTo };
const target = local ? "local" : "remote";

if (!dryRun && !local && process.env.CONFIRM !== "1") {
  console.error("Refusing to write to the remote D1 database.");
  console.error(
    "Set CONFIRM=1 to apply, or add --dry-run to resolve without writing.",
  );
  process.exit(1);
}

const tmdbKey = process.env.TMDB_API_KEY ?? process.env.TMDB_READ_TOKEN;
if (!tmdbKey) {
  console.error("Set TMDB_API_KEY or TMDB_READ_TOKEN.");
  process.exit(1);
}
const key = tmdbKey;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message: string) => console.error(message);
const execFileAsync = promisify(execFile);

const sqlString = (value: string | null | undefined) =>
  value === null || value === undefined
    ? "NULL"
    : "'" + value.replace(/'/g, "''") + "'";

const message = (error: unknown) => (error as Error).message || String(error);

const cleanReason = (value: string) =>
  value
    .replace(/([?&]api_key=)[^&\s]+/gi, "$1REDACTED")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1000);

const isNotFound = (error: unknown) => message(error).startsWith("TMDB 404");

async function tmdb<T>(
  path: string,
  params: Record<string, string | number>,
): Promise<T> {
  const url = new URL("https://api.themoviedb.org/3" + path);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, String(value));
  }
  if (!key.includes(".")) url.searchParams.set("api_key", key);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(url, {
      headers: key.includes(".")
        ? { Authorization: "Bearer " + key }
        : undefined,
      signal: AbortSignal.timeout(30000),
    });
    if (response.ok) return (await response.json()) as T;

    const retry = response.status === 429 || response.status >= 500;
    if (!retry || attempt === 3) {
      const safe = new URL(url);
      safe.searchParams.delete("api_key");
      throw new Error(
        "TMDB " + response.status + " " + response.statusText + " " + safe,
      );
    }

    const retryAfter = Number(response.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter)
      ? Math.min(retryAfter * 1000, 15000)
      : 1000 * (attempt + 1);
    log(
      "TMDB " +
        response.status +
        ", retrying in " +
        Math.round(waitMs / 1000) +
        "s",
    );
    await sleep(waitMs);
  }

  const safe = new URL(url);
  safe.searchParams.delete("api_key");
  throw new Error("TMDB retries exhausted " + safe);
}

const mediaPath = (kind: Kind) => (kind === "movie" ? "movie" : "tv");

async function titleDetail(kind: Kind, id: number): Promise<TmdbDetail> {
  return tmdb<TmdbDetail>("/" + mediaPath(kind) + "/" + id, {
    language: "en-US",
    append_to_response: "external_ids,watch/providers",
  });
}

function toResolved(
  request: RequestRow,
  kind: Kind,
  tmdbId: number,
  detail: TmdbDetail,
): ResolvedTitle {
  const regions = detail["watch/providers"]?.results;
  if (!regions) {
    throw new Error("TMDB detail is missing watch/providers.");
  }
  const offers = REGIONS.filter((region) => {
    const watch = regions?.[region];
    return (
      watch !== undefined &&
      WATCH_TYPES.some((type) => (watch[type]?.length ?? 0) > 0)
    );
  });

  return {
    request,
    kind,
    tmdbId,
    imdbId: detail.external_ids?.imdb_id?.toLowerCase() ?? null,
    offers: [...offers],
  };
}

async function resolveImdb(request: RequestRow): Promise<ResolvedTitle> {
  const imdbId = request.imdb_id!;
  const found = await tmdb<TmdbFind>("/find/" + encodeURIComponent(imdbId), {
    external_source: "imdb_id",
    language: "en-US",
  });
  const movie = found.movie_results?.[0];
  const tv = found.tv_results?.[0];
  const match = movie
    ? { kind: "movie" as const, id: movie.id }
    : tv
      ? { kind: "series" as const, id: tv.id }
      : null;
  if (!match) {
    throw new NeedsReviewError(
      "No TMDB movie or series match for " + imdbId + ".",
    );
  }
  const detail = await titleDetail(match.kind, match.id);
  return toResolved(request, match.kind, match.id, detail);
}

async function resolveTmdb(request: RequestRow): Promise<ResolvedTitle> {
  const id = request.tmdb_id!;
  if (request.kind) {
    try {
      const detail = await titleDetail(request.kind, id);
      return toResolved(request, request.kind, id, detail);
    } catch (error) {
      if (isNotFound(error)) {
        throw new NeedsReviewError(
          "TMDB " + request.kind + " " + id + " was not found.",
        );
      }
      throw error;
    }
  }

  try {
    const detail = await titleDetail("movie", id);
    return toResolved(request, "movie", id, detail);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }

  try {
    const detail = await titleDetail("series", id);
    return toResolved(request, "series", id, detail);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    throw new NeedsReviewError(
      "TMDB id " + id + " is neither a movie nor a series.",
    );
  }
}

async function resolveName(request: RequestRow): Promise<ResolvedTitle> {
  const search = await tmdb<TmdbSearch>("/search/multi", {
    query: request.query,
    language: "en-US",
    include_adult: "false",
    page: 1,
  });
  const matches = new Map<string, { kind: Kind; id: number }>();
  for (const result of search.results ?? []) {
    const kind =
      result.media_type === "movie"
        ? "movie"
        : result.media_type === "tv"
          ? "series"
          : null;
    if (!kind || !Number.isSafeInteger(result.id)) continue;
    const names =
      kind === "movie"
        ? [result.title, result.original_title]
        : [result.name, result.original_name];
    if (!titleNamesMatch(request.query, names)) continue;
    matches.set(kind + ":" + result.id, { kind, id: result.id });
  }

  if (matches.size === 0) {
    throw new NeedsReviewError(
      'No exact TMDB match for "' + request.query + '".',
    );
  }
  if (matches.size > 1) {
    throw new NeedsReviewError(
      'Multiple exact TMDB matches for "' + request.query + '".',
    );
  }

  const match = [...matches.values()][0];
  const detail = await titleDetail(match.kind, match.id);
  return toResolved(request, match.kind, match.id, detail);
}

async function resolveRequest(request: RequestRow): Promise<ResolvedTitle> {
  if (request.imdb_id) return resolveImdb(request);
  if (request.tmdb_id !== null) return resolveTmdb(request);
  return resolveName(request);
}

async function readRequests(): Promise<RequestRow[]> {
  const table = await d1Query<{ name: string }>(
    root,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'title_request'",
    d1Options,
  );
  if (table.length === 0) {
    throw new Error(
      "title_request is missing. Apply db/migrations/0011_title_request.sql before running this workflow.",
    );
  }

  return d1Query<RequestRow>(
    root,
    "SELECT id, request_key, query, imdb_id, tmdb_id, kind, status, title_id, attempts FROM title_request WHERE status = 'pending' OR (status = 'failed' AND attempts < 3) ORDER BY created_at, id LIMIT " +
      limit,
    d1Options,
  );
}

const titleIdFor = (title: ResolvedTitle) =>
  "tmdb:" + title.kind + ":" + title.tmdbId;

async function existingTitleIds(ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  const unique = [...new Set(ids)];
  for (let index = 0; index < unique.length; index += 50) {
    const chunk = unique.slice(index, index + 50);
    const rows = await d1Query<{ id: string }>(
      root,
      "SELECT id FROM title WHERE id IN (" +
        chunk.map((id) => sqlString(id)).join(", ") +
        ")",
      d1Options,
    );
    for (const row of rows) found.add(row.id);
  }
  return found;
}

function importArgs(titles: ResolvedTitle[]): string[] {
  const out = ["exec", "tsx", "scripts/ingest.ts", "--import"];
  if (local) out.push("--local");
  if (persistTo) out.push("--persist-to=" + persistTo);

  const seen = new Set<string>();
  for (const title of titles) {
    // An IMDb id identifies one title, so prefer it. A series without one
    // pins its kind so a movie with the same number cannot win the probe.
    const key = title.imdbId ? "imdb:" + title.imdbId : titleIdFor(title);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(
      title.imdbId
        ? "--imdb-id=" + title.imdbId
        : "--tmdb-id=" +
            (title.kind === "series" ? "series:" : "") +
            title.tmdbId,
    );
  }
  return out;
}

async function main() {
  log("reading requests from " + target + " D1");
  const requests = await readRequests();
  log("read " + requests.length + " requests (limit " + limit + ")");

  let resolved = 0;
  let imported = 0;
  let needsReview = 0;
  let skipped = 0;
  let failed = 0;
  let wouldImport = 0;

  const now = Math.floor(Date.now() / 1000);
  const updates: string[] = [];
  const importable: ResolvedTitle[] = [];

  const markImported = (request: RequestRow, titleId: string) => {
    updates.push(
      "UPDATE title_request SET status = 'imported', title_id = " +
        sqlString(titleId) +
        ", error = NULL, updated_at = " +
        now +
        " WHERE id = " +
        sqlString(request.id) +
        " AND status IN ('pending', 'failed');",
    );
  };
  const markResolved = (
    request: RequestRow,
    status: "needs_review" | "skipped",
    reason: string,
  ) => {
    updates.push(
      "UPDATE title_request SET status = " +
        sqlString(status) +
        ", error = " +
        sqlString(cleanReason(reason)) +
        ", updated_at = " +
        now +
        " WHERE id = " +
        sqlString(request.id) +
        " AND status IN ('pending', 'failed');",
    );
  };
  const markFailed = (request: RequestRow, reason: string) => {
    updates.push(
      "UPDATE title_request SET status = 'failed', attempts = attempts + 1, error = " +
        sqlString(cleanReason(reason)) +
        ", updated_at = " +
        now +
        " WHERE id = " +
        sqlString(request.id) +
        " AND status IN ('pending', 'failed');",
    );
  };

  for (const request of requests) {
    try {
      const title = await resolveRequest(request);
      resolved += 1;
      if (title.offers.length === 0) {
        skipped += 1;
        markResolved(request, "skipped", "No offer in SE, DK, FI, NO, or IS.");
        log(request.query + ": skip (no Nordic offer)");
      } else {
        importable.push(title);
        log(request.query + ": import " + titleIdFor(title));
      }
    } catch (error) {
      if (error instanceof NeedsReviewError) {
        needsReview += 1;
        markResolved(request, "needs_review", message(error));
        log(request.query + ": needs review (" + message(error) + ")");
      } else {
        failed += 1;
        markFailed(request, message(error));
        log(request.query + ": failed (" + message(error) + ")");
      }
    }
    await sleep(80);
  }

  if (importable.length > 0) {
    const present = await existingTitleIds(importable.map(titleIdFor));
    const missing: ResolvedTitle[] = [];
    for (const title of importable) {
      if (present.has(titleIdFor(title))) {
        imported += 1;
        markImported(title.request, titleIdFor(title));
        log(title.request.query + ": already in the catalog");
      } else {
        missing.push(title);
      }
    }

    const distinct = new Set(missing.map(titleIdFor)).size;

    if (dryRun) {
      wouldImport = distinct;
      for (const title of missing) {
        log(
          title.request.query +
            ": would import " +
            titleIdFor(title) +
            " (offers " +
            title.offers.join(", ") +
            ")",
        );
      }
    } else if (missing.length > 0) {
      log(
        "importing " + distinct + " titles (" + missing.length + " requests)",
      );
      try {
        await execFileAsync("pnpm", importArgs(missing), {
          cwd: root,
          maxBuffer: 64 * 1024 * 1024,
          env: { ...process.env, CONFIRM: "1" },
        });
        // Confirm the writer actually produced each title before recording
        // success. A duplicate request still points at the same title row.
        const applied = await existingTitleIds(missing.map(titleIdFor));
        for (const title of missing) {
          const titleId = titleIdFor(title);
          if (applied.has(titleId)) {
            imported += 1;
            markImported(title.request, titleId);
          } else {
            failed += 1;
            markFailed(
              title.request,
              "Import finished without writing " + titleId + ".",
            );
          }
        }
      } catch (error) {
        // A failed import can still have applied earlier chunks. Read the
        // catalog once more so those rows converge to imported instead of
        // burning retries on titles that are already present.
        const applied = await existingTitleIds(missing.map(titleIdFor));
        const reason = cleanReason("Import failed: " + message(error));
        for (const title of missing) {
          const titleId = titleIdFor(title);
          if (applied.has(titleId)) {
            imported += 1;
            markImported(title.request, titleId);
          } else {
            failed += 1;
            markFailed(title.request, reason);
          }
        }
      }
    }
  }

  if (updates.length > 0 && !dryRun) {
    const out = resolve(root, "db/generated/title-requests.apply.sql");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, updates.join("\n") + "\n");
    log("applying " + updates.length + " status updates to " + target + " D1");
    await d1Apply(root, out, d1Options);
  }

  log(
    "done: pending read " +
      requests.length +
      ", resolved " +
      resolved +
      ", imported " +
      imported +
      ", needs_review " +
      needsReview +
      ", skipped " +
      skipped +
      ", failed " +
      failed,
  );
  if (dryRun) {
    log(
      "dry run: would import " +
        wouldImport +
        " titles; nothing was imported or written",
    );
  }
  if (failed > 0) process.exitCode = 1;
}

await main();
