import { serve } from "@hono/node-server";
import { createPersonality } from "@wubbo/brain";
import { existsSync, readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import { resolve } from "node:path";
import { createApp } from "./api/app.ts";
import { ConfigError, DEFAULT_CONFIG_PATH, parseConfig, REPO_ROOT } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { createLivePet, MAILBAG_LIMIT } from "./pets/live-pet.ts";
import { createNewPet } from "./pets/new-pet.ts";
import { createPetLoop } from "./pets/pet-loop.ts";
import { createPetStore } from "./pets/pet-store.ts";
import { moveIntoCurrentWorld } from "./pets/world-upgrade.ts";

const log = (message: string) => {
  console.log(`[wubbo] ${message}`);
};

/** How many saved events to read back to refill the log after a restart. */
const EVENTS_TO_RESTORE = 200;

function loadConfig() {
  const path = process.env.WUBBO_CONFIG ? resolve(process.env.WUBBO_CONFIG) : DEFAULT_CONFIG_PATH;
  const yaml = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (yaml === null) log(`No config file at ${path}, using the defaults.`);
  return parseConfig({ yaml, path, env: process.env });
}

function main() {
  const config = loadConfig();
  const db = openDatabase(config.database.path);
  const store = createPetStore(db);

  let stored = store.loadFirst();
  if (!stored) {
    const seed = config.pet.seed ?? randomInt(1, 2 ** 31 - 1);
    stored = store.create(
      createNewPet({
        name: config.pet.name,
        personality: config.pet.personality,
        seed,
        nowMs: Date.now(),
      }),
      Date.now(),
    );
    log(`${stored.state.name} the wubbo was born (seed ${seed.toString()}).`);
  } else {
    log(`Welcome back, ${stored.state.name}.`);
    const upgrade = moveIntoCurrentWorld(stored);
    if (upgrade.moved) {
      stored = upgrade.pet;
      log(
        `${stored.state.name} moved into the new world (world v${stored.world.version.toString()}).`,
      );
    }
  }

  const live = createLivePet({
    stored,
    recentEvents: store.recentEvents(stored.id, EVENTS_TO_RESTORE),
    recentHeard: store.recentEvents(stored.id, MAILBAG_LIMIT, "heard"),
  });
  // The config is where personal settings live, so a changed name or personality applies.
  live.applySettings(config.pet.name, createPersonality(config.pet.personality));

  // Suggestions for things it could always do aren't wishes: off the list, if any were saved.
  const dropped = store.dropStandingWishes(stored.id, stored.world);
  if (dropped > 0)
    log(`Dropped ${dropped.toString()} suggestion(s) for things it could always do.`);
  // Anything visitors wished for that this world now has (an update added it) comes true.
  for (const wish of store.grantWishes(stored.id, stored.world, Date.now())) {
    live.announce([{ type: "wishGranted", atMs: live.simNowMs, ...wish }]);
    log(`A wish came true: ${wish.about} (${wish.count.toString()} asked).`);
  }

  const loop = createPetLoop({
    live,
    store,
    clockOriginMs: stored.clockOriginMs,
    now: Date.now,
    log,
  });
  loop.start(); // The first update catches up on any time the server was off.

  const webRoot = resolve(REPO_ROOT, "apps/web/dist");
  const hasWebApp = existsSync(resolve(webRoot, "index.html"));
  const app = createApp({
    loop,
    webRoot: hasWebApp ? webRoot : null,
    now: Date.now,
    behindCloudflare: config.server.behindCloudflare,
  });

  const server = serve(
    { fetch: app.fetch, hostname: config.server.host, port: config.server.port },
    (info) => {
      log(`Listening on http://${config.server.host}:${info.port.toString()}`);
      if (!hasWebApp) log("No built web app (pnpm build), so only the API is served.");
    },
  );

  // Ctrl+C or `docker stop`: save the pet, then exit.
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log(`${signal}: saving and stopping.`);
    loop.stop();
    db.$client.close();
    server.close();
    // Open SSE connections would keep the process alive; the pet is saved, so just go.
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

try {
  main();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(`[wubbo] ${error.message}`);
  } else {
    console.error("[wubbo] Couldn't start:", error);
  }
  process.exit(1);
}
