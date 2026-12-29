import type { Reaction } from "./scene/reactions.ts";
import {
  createPet,
  createRng,
  createStarterWorld,
  describeActivity,
  needsFrom,
  randomBetween,
  STARTER_BIOMES,
} from "@wubbo/brain";
import { createHud, type Hud } from "./hud/hud.ts";
import { connectToServer, type ConnectionStatus } from "./live/server-pet.ts";
import { connectPatiently, isOutOfDate } from "./live/patient-connect.ts";
import { createStartNotice, type StartNotice } from "./hud/start-notice.ts";
import { createLandingCard, type ControlHint } from "./hud/landing-card.ts";
import type { PetView } from "./pet-view.ts";
import { isTouchDevice } from "./player/touch-controls.ts";
import { createMinimap } from "./hud/minimap.ts";
import { createGardenScene, type GardenScene } from "./scene/garden-scene.ts";
import { createPetSim } from "./sim/pet-sim.ts";
import { isStartBiome, nearThing, startIn } from "./sim/biome-start.ts";
import { parsePersonalityParam } from "./sim/personality-param.ts";

const DEFAULT_NAME = "Wubbo";
const MAX_NAME_LENGTH = 24;

/** Milliseconds since local midnight, so the simulated clock starts at the real time of day. */
function msSinceMidnight(now: Date): number {
  return ((now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds()) * 1000;
}

/** The HUD's buttons that need the scene (made after the HUD). */
interface ViewHandlers {
  readonly onFindPet: () => void;
  readonly onFly: () => void;
  readonly onRise: (rise: number) => void;
  readonly onTrain: () => void;
  /** Plays the pet's reaction to what a visitor just did. */
  readonly react: (kind: Reaction) => void;
}

/** What the page runs: the pet itself plus what to do each frame. */
interface Mode {
  readonly view: PetView;
  readonly hud: Hud;
  /** Advances by a frame's worth of real time. */
  advance(dtSeconds: number): void;
  /** The small print in the corner: the connection to the server, or the local seed. */
  readonly footer: () => string;
}

/** The real pet, which lives on the server. Everyone who opens the page sees the same one. */
async function serverMode(
  hudElement: HTMLElement,
  viewHandlers: ViewHandlers,
  notice: StartNotice,
): Promise<Mode> {
  // If the server isn't there (still starting, restarting, not running), say so and keep
  // trying: the page carries on by itself once it answers.
  const pet = await connectPatiently(connectToServer, () => {
    notice.show(
      `Can't reach ${DEFAULT_NAME}'s server yet`,
      "Trying again every few seconds. Running it yourself? Start it with pnpm dev, or add ?local to the address to run the pet in this tab.",
      "problem",
    );
  });
  notice.show(`Found ${pet.state.name}. Getting the garden ready…`);
  const report = (message: string | null) => {
    if (message) hud.notify(message);
  };
  const hud = createHud(hudElement, {
    onFeed: () => {
      viewHandlers.react("feed");
      void pet.interact("feed").then(report);
    },
    onPat: () => {
      viewHandlers.react("pat");
      void pet.interact("pet").then(report);
    },
    onSay: (said) => pet.say(said),
    onMailbag: () => pet.loadMailbag(),
    onWishes: () => pet.loadWishes(),
    onDigest: () => {
      pet
        .loadDigests()
        .then((digests) => {
          hud.showDigests(pet.state.name, digests);
        })
        .catch(() => {
          hud.notify("Couldn't load the Daily Digest");
        });
    },
    ...viewHandlers,
  });
  const statusText: Record<ConnectionStatus, string> = {
    live: "live",
    reconnecting: "reconnecting…",
  };
  pet.onStatusChange((status) => {
    hud.setFooter(statusText[status]);
  });
  return {
    view: pet,
    hud,
    advance: (dt) => {
      pet.advance(dt);
    },
    footer: () => statusText[pet.status],
  };
}

/**
 * `?local`: the brain runs in this tab, with a speed control, and nothing is saved. For
 * trying things out: `?local&seed=42&hour=21` (a fixed seed, starting at 9pm).
 */
function localMode(
  hudElement: HTMLElement,
  params: URLSearchParams,
  viewHandlers: ViewHandlers,
): Mode {
  const requestedName = params.get("name")?.trim();
  const name = requestedName ? requestedName.slice(0, MAX_NAME_LENGTH) : DEFAULT_NAME;
  const requestedSeed = Number(params.get("seed"));
  // The browser may use real randomness; only the brain must be seeded.
  const seed =
    Number.isInteger(requestedSeed) && requestedSeed > 0
      ? requestedSeed
      : Math.floor(Math.random() * 2 ** 31);

  // Every visit starts fresh: give it varied needs so something happens soon rather than an
  // hour of contented sitting.
  const startRng = createRng(seed ^ 0x57a7);
  const needs = needsFrom(() => Math.round(randomBetween(startRng, 35, 90)));

  // ?hour=22 starts the clock at that time of day (handy for seeing night), else it's now;
  // &day=3 starts on that day (the first day's weather is always fair).
  const requestedHour = Number(params.get("hour"));
  const requestedDay = Number(params.get("day"));
  const startDay = Number.isInteger(requestedDay) && requestedDay >= 1 ? requestedDay - 1 : 0;
  const startMs =
    startDay * 24 * 3_600_000 +
    (params.has("hour") && requestedHour >= 0 && requestedHour < 24
      ? requestedHour * 3_600_000
      : msSinceMidnight(new Date()));

  // ?biome=desert starts the pet (and so you, next to it) somewhere in that biome, for visiting
  // without walking half way round the planet.
  const world = createStarterWorld();
  const biome = params.get("biome");
  // ?near=castle starts it beside a thing, by its id: handy for seeing something new.
  const position =
    nearThing(world, params.get("near")) ??
    (isStartBiome(biome) ? startIn(world, STARTER_BIOMES, biome, createRng(seed ^ 0xb10e)) : null);

  // ?personality=playful=0.5,lazy=-0.2 (as in brain:sim): otherwise an average pet.
  const personality = parsePersonalityParam(params.get("personality"));
  const sim = createPetSim({
    // (exactOptionalPropertyTypes: leave `position` out rather than pass undefined.)
    pet: createPet(
      position ? { name, needs, position, personality } : { name, needs, personality },
    ),
    world,
    seed,
    startMs,
  });

  const hud = createHud(hudElement, {
    onFeed: () => {
      viewHandlers.react("feed");
      sim.interact("feed");
    },
    onPat: () => {
      viewHandlers.react("pat");
      sim.interact("pet");
    },
    onSay: (said) => Promise.resolve(sim.say(said)),
    onMailbag: () => Promise.resolve(sim.mailbag),
    onWishes: () => Promise.resolve(sim.wishBoard),
    onDigest: () => {
      hud.showDigests(sim.state.name, sim.digests);
    },
    ...viewHandlers,
    onSpeed: (speed) => {
      sim.setSpeed(speed);
    },
  });

  return {
    view: sim,
    hud,
    advance: (dt) => {
      sim.advance(dt);
    },
    footer: () => `local · seed ${seed.toString()}`,
  };
}

/** Shown from the first moment until the garden's drawn: never a blank page. */
const notice = createStartNotice();
notice.show(`Finding ${DEFAULT_NAME}…`);

async function main() {
  const worldElement = document.getElementById("world");
  const hudElement = document.getElementById("hud");
  if (!worldElement || !hudElement) throw new Error("index.html is missing #world or #hud");

  const params = new URLSearchParams(window.location.search);
  if (params.has("local") && params.has("looks")) {
    hudElement.hidden = true;
    const { showLooks } = await import("./scene/look-viewer.ts");
    await showLooks(worldElement, DEFAULT_NAME);
    notice.done();
    return;
  }
  // The HUD is built before the scene exists, so its buttons call through these, which are
  // filled in once the scene is ready.
  let findPet: () => void = () => undefined;
  let flight: GardenScene["flight"] | null = null;
  let train: GardenScene["train"] | null = null;
  let react: (kind: Reaction) => void = () => undefined;
  const viewHandlers: ViewHandlers = {
    react: (kind) => {
      react(kind);
    },
    onFindPet: () => {
      findPet();
    },
    onFly: () => {
      flight?.toggle();
    },
    onRise: (rise) => {
      flight?.setRise(rise);
    },
    onTrain: () => {
      train?.toggle();
    },
  };
  const mode = params.has("local")
    ? localMode(hudElement, params, viewHandlers)
    : await serverMode(hudElement, viewHandlers, notice);
  const { view, hud } = mode;

  // Every visit starts out in space, looking at the whole planet; Enter swoops you down.
  const scene = await createGardenScene(worldElement, view.world, {
    landing: true,
    playSound(effect, volume) {
      if (view.speed !== 0) hud.playSound(effect, volume);
    },
  });
  findPet = () => {
    scene.goToPet();
  };
  flight = scene.flight;
  train = scene.train;
  const minimap = createMinimap(hud.mapBox, view.world, STARTER_BIOMES);
  react = (kind) => {
    scene.react(kind);
  };
  // Up in space, the HUD waits: just the planet and a card to go down and visit.
  hudElement.classList.add("landing");
  // How to get about, on the card up in space, so it's read before you go down.
  const controls: readonly ControlHint[] = isTouchDevice()
    ? [
        ["Left side", "move"],
        ["Right side", "look"],
        ["Tap", "jump"],
        ["🪽", "fly"],
      ]
    : [
        ["WASD", "move"],
        ["Shift", "run"],
        ["Space", "jump"],
        ["Right-click", "+ drag to look"],
        ["←↑↓→", "look"],
        ["G", "fly"],
        ["F", `find ${view.state.name}`],
      ];
  const landingCard = createLandingCard(view.state.name, controls, () => {
    landingCard.remove();
    void scene.enter().then(() => {
      hudElement.classList.remove("landing");
    });
  });
  hud.setFooter(mode.footer());
  // Which graphics API the garden ended up on (WebGPU, or the WebGL 2 fallback): for
  // whoever's debugging, not for visitors.
  console.info(`[wubbo] 3D garden drawn with ${scene.backend}`);
  // "Wubbo" is the species; only add it when the pet has a name of its own.
  const name = view.state.name;
  document.title = name === DEFAULT_NAME ? "Wubbo" : `${name} · a wubbo`;

  // ?stats shows what the renderer is doing in the corner, for keeping the garden fast.
  const showStats = params.has("stats");
  let statsTimer = 0;

  notice.done();
  scene.start((dt) => {
    if (showStats && (statsTimer += dt) > 0.5) {
      statsTimer = 0;
      const { fps, drawCalls, triangles } = scene.stats();
      hud.setFooter(
        `${fps.toString()} fps · ${drawCalls.toString()} draws · ${Math.round(triangles / 1000).toString()}k triangles`,
      );
    }
    mode.advance(dt);
    scene.update(view.state, view.world, dt, view.nowMs);
    if (scene.landing) landingCard.setStatus(describeActivity(view.state));
    hud.update(view);
    hud.setFlying(scene.flight.flying);
    hud.setTrain(scene.train.can);
    const you = scene.whereYouAre();
    // The pet where it's drawn: on the train while it rides, not on the platform it left.
    minimap.draw(you.at, you.facing, scene.whereThePetIs(), view.world, performance.now(), {
      animals: scene.whereAnimalsAre(),
      train: scene.whereTheTrainIs(),
    });
  });
}

main().catch((error: unknown) => {
  console.error(error);
  const reason = error instanceof Error ? error.message : String(error);
  notice.show(
    "Couldn't start the garden",
    isOutOfDate(error) ? `${reason}.` : `${reason}. Reloading the page may help.`,
    "problem",
  );
});
