import { defineConfig } from "drizzle-kit";

// Generate-only: Wrangler D1 migrations remain the DDL runner.
export default defineConfig({
  dialect: "sqlite",
  schema: "./app/db/schema.ts",
  out: "./db/drizzle",
});
