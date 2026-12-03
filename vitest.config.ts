import { defineConfig } from "vitest/config";

// Each workspace package is its own Vitest project with its own vitest.config.ts.
// `pnpm test` in the root runs them all.
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
  },
});
