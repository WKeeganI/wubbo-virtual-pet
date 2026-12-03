import { defineConfig } from "drizzle-kit";

// Used by `pnpm --filter @wubbo/server db:generate`, which compares src/db/schema.ts with
// the last migration and writes a new SQL migration into ./drizzle. The server applies
// pending migrations itself on start-up.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
