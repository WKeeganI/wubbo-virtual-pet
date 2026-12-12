// What visitors wish for most, and what the pet thinks of each: `pnpm wishes`.
// On the Pi: `docker compose exec wubbo node apps/server/src/wishes.ts`.
// It reads the database only; it doesn't change anything.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_CONFIG_PATH, parseConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { createPetStore } from "./pets/pet-store.ts";
import { formatWishes } from "./pets/wishes-report.ts";

/** How many wishes to list. */
const LIMIT = Number(process.argv[2] ?? 30);

const path = process.env.WUBBO_CONFIG ? resolve(process.env.WUBBO_CONFIG) : DEFAULT_CONFIG_PATH;
const yaml = existsSync(path) ? readFileSync(path, "utf8") : null;
const config = parseConfig({ yaml, path, env: process.env });
const store = createPetStore(openDatabase(config.database.path));
const pet = store.loadFirst();
if (!pet) {
  console.log("There's no pet yet.");
} else {
  console.log(formatWishes(store.topWishes(pet.id, LIMIT), pet.state, pet.world, Date.now()));
}
