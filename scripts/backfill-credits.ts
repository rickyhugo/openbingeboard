// One-off credit backfill. Reads the catalog from D1, fetches TMDB credits
// for titles that have none, and writes idempotent SQL chunks that a second
// run can reapply. Ingest keeps new titles current; this fills the back
// catalogue and the person search index.
import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  creditStatements,
  toTitleCredits,
  type TitleCredit,
  type TmdbCreditDetail,
} from "./lib/credits";

interface TitleRow {
  id: string;
  tmdb_id: number;
  kind: "movie" | "series";
}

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
const includeExisting = args.has("all");
const limit = args.has("limit")
  ? numberArg("limit", Number.POSITIVE_INFINITY)
  : Number.POSITIVE_INFINITY;
const offset = Math.max(0, Math.floor(numberArg("offset", 0)));
const concurrency = Math.max(
  1,
  Math.min(8, Math.round(numberArg("concurrency", 6))),
);
const requestDelay = Math.max(0, numberArg("delay", 200));
const language = args.get("language") ?? "en-US";
const chunkTitles = numberArg("chunk-titles", 200);
const chunkBytes = numberArg("chunk-bytes", 1_500_000);
const out = args.get("out") ?? "db/generated/credits";
const target = local ? "--local" : "--remote";

if (!dryRun && !local && process.env.CONFIRM !== "1") {
  console.error("Refusing to write to the remote D1 database.");
  console.error(
    "Set CONFIRM=1 to apply, or add --dry-run to generate SQL only.",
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

async function run(command: string, commandArgs: string[]) {
  const { stdout } = await execFileAsync(command, commandArgs, {
    cwd: root,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

// wrangler d1 execute --json prints one entry per statement. The catalog is
// read-only here; applying a chunk is the only write, and that needs CONFIRM.
async function d1<T>(statement: string): Promise<T[]> {
  const stdout = await run("pnpm", [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "openbingeboard",
    target,
    "--json",
    "--command",
    statement,
  ]);
  const parsed = JSON.parse(stdout) as {
    results?: T[];
    success?: boolean;
    error?: string;
  }[];
  const first = parsed[0];
  if (!first?.success) {
    throw new Error(first?.error ?? "D1 query failed: " + statement);
  }
  return first.results ?? [];
}

// TMDB asks for backoff on 429 and its 5xx responses are transient. Four
// attempts with a growing delay cover a short outage without hanging a run.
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
      throw new Error(
        "TMDB " + response.status + " " + response.statusText + " " + url,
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

  throw new Error("TMDB retries exhausted " + url);
}

const mediaPath = (kind: TitleRow["kind"]) =>
  kind === "movie" ? "movie" : "tv";

async function main() {
  const startedAt = Date.now();
  log("reading titles from " + (local ? "local" : "remote") + " D1");

  const titles = await d1<TitleRow>(
    "SELECT id, tmdb_id, kind FROM title ORDER BY popularity DESC, id",
  );

  let candidates = titles;
  if (!includeExisting) {
    const credited = new Set(
      (
        await d1<{ title_id: string }>(
          "SELECT DISTINCT title_id FROM title_cast",
        )
      ).map((row) => row.title_id),
    );
    candidates = titles.filter((row) => !credited.has(row.id));
  }

  const window = candidates.slice(
    offset,
    Number.isFinite(limit) ? offset + limit : undefined,
  );
  log(
    candidates.length +
      " of " +
      titles.length +
      " titles need credits; processing " +
      window.length +
      " from offset " +
      offset,
  );

  if (window.length === 0) {
    log("nothing to do");
    return;
  }

  const results = new Array<TitleCredit[] | null>(window.length).fill(null);
  let next = 0;
  let done = 0;
  let failures = 0;
  let empty = 0;

  const worker = async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= window.length) return;
      const row = window[index];
      try {
        const detail = await tmdb<TmdbCreditDetail>(
          "/" + mediaPath(row.kind) + "/" + row.tmdb_id,
          { language, append_to_response: "credits" },
        );
        const credits = toTitleCredits(row.kind, detail);
        if (credits.length === 0) {
          empty += 1;
        } else {
          results[index] = credits;
        }
      } catch (error) {
        failures += 1;
        log("failed " + row.id + ": " + (error as Error).message);
      }

      done += 1;
      if (done % 25 === 0 || done === window.length) {
        log(
          "fetched " +
            done +
            "/" +
            window.length +
            " (" +
            failures +
            " failed, " +
            empty +
            " without credits)",
        );
      }
      await sleep(requestDelay);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, window.length) }, worker),
  );

  const outPath = resolve(root, out);
  const dir = dirname(outPath);
  mkdirSync(dir, { recursive: true });
  const prefix = basename(outPath);
  for (const file of readdirSync(dir)) {
    if (file.startsWith(prefix + ".part-") && file.endsWith(".sql")) {
      rmSync(join(dir, file));
    }
  }

  let buffer: string[] = [];
  let bytes = 0;
  let titlesInChunk = 0;
  let statements = 0;
  let written = 0;
  const files: string[] = [];

  const flush = async () => {
    if (buffer.length === 0) return;
    const name =
      out + ".part-" + String(files.length + 1).padStart(3, "0") + ".sql";
    const path = join(dir, basename(name));
    writeFileSync(path, buffer.join("\n") + "\n");
    files.push(path);
    buffer = [];
    bytes = 0;
    titlesInChunk = 0;

    if (dryRun) {
      log("wrote " + name + " (" + statements + " statements so far)");
      return;
    }
    log("applying " + name);
    await run("pnpm", [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "openbingeboard",
      target,
      "--file",
      path,
    ]);
  };

  for (const [index, row] of window.entries()) {
    const credits = results[index];
    if (!credits) continue;
    for (const statement of creditStatements(row.id, credits)) {
      buffer.push(statement);
      bytes += statement.length + 1;
      statements += 1;
    }
    written += 1;
    titlesInChunk += 1;
    if (bytes >= chunkBytes || titlesInChunk >= chunkTitles) await flush();
  }
  await flush();

  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  log(
    "done: " +
      written +
      " titles, " +
      statements +
      " statements in " +
      files.length +
      " chunks, " +
      failures +
      " failed, " +
      empty +
      " without credits, " +
      seconds +
      "s",
  );
  if (dryRun) log("dry run: nothing was applied");
  else if (!local) log("applied to remote D1");

  if (failures > 0) process.exit(1);
}

await main();
