import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "~/db/schema";

export function createDb(binding: D1Database = env.DB) {
  return drizzle(binding, { schema });
}

export const getDb = () => createDb();

export type Db = ReturnType<typeof getDb>;
