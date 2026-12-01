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
  // D1 uploads intermittently return an internal error under load. The apply
  // is idempotent, so a retry is safe; a real SQL error fails the same way
  // every time and surfaces after the last attempt.
  const retryable =
    /InternalError|File could not be uploaded|Please retry|timed out|502|503|504|ECONNRESET|fetch failed/i;
  const attempts = 4;
  for (let attempt = 1; ; attempt++) {
    try {
      await execFileAsync("pnpm", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
      return;
    } catch (error) {
      const message = describe(error);
      if (attempt === attempts || !retryable.test(message)) {
        throw new Error("D1 apply failed for " + file + ": " + message);
      }
      console.error(
        "D1 apply attempt " + attempt + " failed for " + file + ", retrying",
      );
      await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
    }
  }
}
