// Read and apply helpers around the Wrangler D1 CLI. The refresh path uses
// the same database name as the normal ingest, and --persist-to lets a test
// run against a copied local database without touching the dev state.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface D1Options {
  local: boolean;
  persistTo?: string;
}

const target = (options: D1Options) => (options.local ? "--local" : "--remote");

function describe(error: unknown): string {
  const stderr = (error as { stderr?: string }).stderr?.trim();
  return stderr || (error as Error).message;
}

export async function d1Query<T>(
  cwd: string,
  statement: string,
  options: D1Options,
): Promise<T[]> {
  const args = [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "openbingeboard",
    target(options),
    "--json",
    "--command",
    statement,
  ];
  if (options.persistTo) args.push("--persist-to", options.persistTo);

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync("pnpm", args, {
      cwd,
      maxBuffer: 64 * 1024 * 1024,
    }));
  } catch (error) {
    throw new Error("D1 query failed: " + describe(error));
  }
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

export async function d1Apply(
  cwd: string,
  file: string,
  options: D1Options,
): Promise<void> {
  const args = [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "openbingeboard",
    target(options),
    "--file",
    file,
  ];
  if (options.persistTo) args.push("--persist-to", options.persistTo);
  try {
    await execFileAsync("pnpm", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    throw new Error("D1 apply failed for " + file + ": " + describe(error));
  }
}
