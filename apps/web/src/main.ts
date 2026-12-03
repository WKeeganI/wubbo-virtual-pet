import { createPet, createRng, createStarterWorld, needsFrom, randomBetween } from "@wubbo/brain";
import { createHud } from "./hud/hud.ts";
import { createGardenScene } from "./scene/garden-scene.ts";
import { createPetSim } from "./sim/pet-sim.ts";

const DEFAULT_NAME = "Wubbo";
const MAX_NAME_LENGTH = 24;

/** Milliseconds since local midnight, so the simulated clock starts at the real time of day. */
function msSinceMidnight(now: Date): number {
  return ((now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds()) * 1000;
}

async function main() {
  const worldElement = document.getElementById("world");
  const hudElement = document.getElementById("hud");
  if (!worldElement || !hudElement) throw new Error("index.html is missing #world or #hud");

  // Optional URL settings: ?name=Pebble&seed=42
  const params = new URLSearchParams(window.location.search);
  const requestedName = params.get("name")?.trim();
  const name = requestedName ? requestedName.slice(0, MAX_NAME_LENGTH) : DEFAULT_NAME;
  const requestedSeed = Number(params.get("seed"));
  // The browser may use real randomness; only the brain must be seeded.
  const seed =
    Number.isInteger(requestedSeed) && requestedSeed > 0
      ? requestedSeed
      : Math.floor(Math.random() * 2 ** 31);

  // Until M3 saves the pet, every visit starts fresh: give it varied needs so something
  // happens soon rather than an hour of contented sitting.
  const startRng = createRng(seed ^ 0x57a7);
  const needs = needsFrom(() => Math.round(randomBetween(startRng, 35, 90)));

  const world = createStarterWorld();
  const sim = createPetSim({
    pet: createPet({ name, needs }),
    world,
    seed,
    startMs: msSinceMidnight(new Date()),
  });

  const scene = await createGardenScene(worldElement, sim.world);
  const throwRng = createRng(seed ^ 0x5eed);
  const hud = createHud(hudElement, {
    onFeed: () => {
      sim.interact("feed");
    },
    onPat: () => {
      sim.interact("pet");
    },
    onThrowBall: () => {
      const reach = sim.world.halfSize * 0.8;
      sim.throwBall({
        x: randomBetween(throwRng, -reach, reach),
        z: randomBetween(throwRng, -reach, reach),
      });
    },
    onSpeed: (speed) => {
      sim.setSpeed(speed);
    },
  });
  hud.setFooter(`${scene.backend} · seed ${seed.toString()}`);
  // "Wubbo" is the species; only add it when the pet has a name of its own.
  document.title = name === DEFAULT_NAME ? "Wubbo" : `${name} · a wubbo`;

  scene.start((dt) => {
    sim.advance(dt);
    scene.update(sim.state, sim.world, dt);
    hud.update(sim);
  });
}

main().catch((error: unknown) => {
  console.error(error);
  const message = document.createElement("p");
  message.className = "fatal";
  message.textContent = `Couldn't start the garden: ${error instanceof Error ? error.message : String(error)}`;
  document.body.append(message);
});
