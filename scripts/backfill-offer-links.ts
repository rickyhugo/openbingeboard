// One-off offer link backfill. Earlier refresh and import runs replaced
// provider deep links with TMDB's regional watch page. This reads the rows
// that still hold that fallback, groups them by title and region, asks
// JustWatch for the provider URLs, and updates only rows that are still
// fallback. A second run reads the fallback rows again, so it resumes
// naturally and never overwrites a provider link.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { d1Apply, d1Query } from "./lib/d1";
import { justwatchLinks } from "./lib/justwatch";
import { providerFallbackLink } from "../app/lib/provider-fallback";

type Kind = "movie" | "series";

interface FallbackRow {
  title_id: string;
  region: string;
  provider_id: number;
  provider_name: string;
  monetization: string;
  name: string;
  original_name: string | null;
  year: number | null;
  kind: Kind;
  popularity: number;
}

interface OfferKey {
  providerId: number;
  providerName: string;
  monetization: string;
}

interface Group {
  titleId: string;
  region: string;
  kind: Kind;
  name: string;
  originalName: string | null;
  year: number | null;
  offers: OfferKey[];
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
const persistTo = args.get("persist-to");
const delay = Math.max(0, numberArg("delay", 100));
const limit = args.has("limit")
  ? Math.max(1, Math.floor(numberArg("limit", 1)))
  : Number.POSITIVE_INFINITY;
const region = args.get("region")?.trim().toUpperCase() ?? null;
const out = resolve(root, args.get("out") ?? "db/generated/links");
const d1Options = { local, persistTo };
const target = local ? "local" : "remote";

if (region !== null && !/^[A-Z]{2}$/.test(region)) {
  console.error("Invalid region code: " + region);
  process.exit(1);
}

if (!dryRun && !local && process.env.CONFIRM !== "1") {
  console.error("Refusing to write to the remote D1 database.");
  console.error(
    "Set CONFIRM=1 to apply, or add --dry-run to generate SQL only.",
  );
  process.exit(1);
}

const log = (message: string) => console.error(message);

const sqlString = (value: string | null | undefined) =>
  value === null || value === undefined
    ? "NULL"
    : "'" + value.replace(/'/g, "''") + "'";

const regionFilter =
  region === null ? "" : " AND o.region = " + sqlString(region);
const fallbackFilter = "o.link LIKE '%themoviedb.org%'";

async function main() {
  const startedAt = Math.floor(Date.now() / 1000);
  log("reading fallback offers from " + target + " D1");

  const rows = await d1Query<FallbackRow>(
    root,
    `SELECT o.title_id, o.region, o.provider_id, p.name AS provider_name,
        o.monetization, t.name, t.original_name, t.year, t.kind, t.popularity
      FROM offer o
      JOIN title t ON t.id = o.title_id
      JOIN provider p ON p.id = o.provider_id
      WHERE ${fallbackFilter}${regionFilter}
      ORDER BY t.popularity DESC, t.id, o.region`,
    d1Options,
  );

  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = row.title_id + "\n" + row.region;
    let group = groups.get(key);
    if (!group) {
      group = {
        titleId: row.title_id,
        region: row.region,
        kind: row.kind,
        name: row.name,
        originalName: row.original_name,
        year: row.year,
        offers: [],
      };
      groups.set(key, group);
    }
    group.offers.push({
      providerId: row.provider_id,
      providerName: row.provider_name,
      monetization: row.monetization,
    });
  }

  const allGroups = [...groups.values()];
  const window = allGroups.slice(0, Number.isFinite(limit) ? limit : undefined);
  log(
    rows.length +
      " fallback links in " +
      allGroups.length +
      " title/region groups; processing " +
      window.length,
  );

  if (window.length === 0) {
    log("nothing to do");
    return;
  }

  const dir = dirname(out);
  const prefix = basename(out);
  mkdirSync(dir, { recursive: true });
  for (const file of readdirSync(dir)) {
    if (file.startsWith(prefix + ".part-") && file.endsWith(".sql")) {
      rmSync(join(dir, file));
    }
  }

  const chunkBytes = 1_500_000;
  const chunkGroups = 200;
  let buffer: string[] = [];
  let bufferBytes = 0;
  let bufferGroups = 0;
  let chunkIndex = 0;
  let processed = 0;
  let updated = 0;
  let unmatchedGroups = 0;
  let failedGroups = 0;
  let consecutiveFailures = 0;

  const flush = async () => {
    if (buffer.length === 0) return;
    chunkIndex += 1;
    const name =
      prefix + ".part-" + String(chunkIndex).padStart(3, "0") + ".sql";
    const path = join(dir, name);
    writeFileSync(path, buffer.join("\n") + "\n");
    log(
      "chunk " +
        name +
        " (" +
        bufferGroups +
        " groups, " +
        buffer.length +
        " updates)",
    );
    if (!dryRun) {
      await d1Apply(root, path, d1Options);
      log("applied " + name);
    }
    buffer = [];
    bufferBytes = 0;
    bufferGroups = 0;
  };

  let justwatchUnavailable = false;
  let exactLinks = 0;
  let fallbackLinks = 0;

  for (const group of window) {
    processed += 1;
    let deepLinks: Map<string, string> | null = null;
    if (!justwatchUnavailable) {
      deepLinks = await justwatchLinks(
        {
          kind: group.kind,
          name: group.name,
          searchTitle: group.name.trim() || group.originalName,
          year: group.year,
        },
        group.region,
        { delayMs: delay },
      );

      if (deepLinks === null) {
        failedGroups += 1;
        consecutiveFailures += 1;
        if (consecutiveFailures >= 5) {
          justwatchUnavailable = true;
          log(
            "JustWatch unavailable after 5 failures; using provider fallback links for the remaining groups",
          );
        }
      } else {
        consecutiveFailures = 0;
      }
    }

    let groupUpdates = 0;
    for (const offer of group.offers) {
      const exact =
        deepLinks?.get(offer.providerId + ":" + offer.monetization) ?? null;
      const url =
        exact ??
        providerFallbackLink(offer.providerName, group.region, group.name);
      if (!url) continue;
      const statement =
        "UPDATE offer SET link = " +
        sqlString(url) +
        ", updated_at = " +
        startedAt +
        " WHERE title_id = " +
        sqlString(group.titleId) +
        " AND region = " +
        sqlString(group.region) +
        " AND provider_id = " +
        offer.providerId +
        " AND monetization = " +
        sqlString(offer.monetization) +
        " AND link LIKE '%themoviedb.org%';";
      buffer.push(statement);
      bufferBytes += statement.length + 1;
      groupUpdates += 1;
      if (exact) exactLinks += 1;
      else fallbackLinks += 1;
    }

    if (groupUpdates === 0) {
      unmatchedGroups += 1;
      if (processed % 25 === 0) {
        log(
          "progress " +
            processed +
            "/" +
            window.length +
            " groups, " +
            updated +
            " links, " +
            unmatchedGroups +
            " without a match",
        );
      }
      continue;
    }

    updated += groupUpdates;
    bufferGroups += 1;
    if (bufferBytes >= chunkBytes || bufferGroups >= chunkGroups) {
      await flush();
    }
    if (processed % 25 === 0) {
      log(
        "progress " +
          processed +
          "/" +
          window.length +
          " groups, " +
          updated +
          " links, " +
          unmatchedGroups +
          " without a match",
      );
    }
  }

  await flush();

  let remaining: number;
  if (dryRun) {
    remaining = Math.max(0, rows.length - updated);
  } else {
    const counts = await d1Query<{ n: number }>(
      root,
      "SELECT count(*) AS n FROM offer o WHERE " +
        fallbackFilter +
        regionFilter,
      d1Options,
    );
    remaining = Number(counts[0]?.n ?? 0);
  }

  const seconds = (Date.now() / 1000 - startedAt).toFixed(1);
  log(
    "done: " +
      allGroups.length +
      " groups (" +
      processed +
      " processed), " +
      updated +
      " links updated (" +
      exactLinks +
      " exact, " +
      fallbackLinks +
      " provider fallback), " +
      (unmatchedGroups + failedGroups) +
      " groups with no JustWatch match (" +
      failedGroups +
      " resolver failures), " +
      remaining +
      " TMDB fallback links remain, " +
      chunkIndex +
      " chunks, " +
      seconds +
      "s",
  );
  if (dryRun) {
    log("dry run: nothing applied; SQL in " + dir);
  } else {
    log("applied to " + target + " D1");
  }
}

await main();
