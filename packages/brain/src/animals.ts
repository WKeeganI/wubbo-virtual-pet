import type { Biome, BiomeMap } from "./biomes.ts";
import { isWalkable, lineIsClear, routeTo } from "./paths.ts";
import { between, distance, randomPoint, travel, type Point } from "./planet.ts";
import { createRng, randomBetween, type Rng } from "./rng.ts";
import type { ActionDef, Meadow, World, WorldObject } from "./world.ts";

/*
 * The animals that roam the planet's biomes (world 19): a cat about town, rabbits and deer in
 * the forest, crabs on the beaches, lizards in the desert, penguins and a fox in the snow.
 * Each group goes round a loop of its own through its biome (`Roaming`), and the pet can go
 * and meet them when they're about: stroke the cat, chase the rabbits, watch the deer. They
 * please different personalities (by their tags), and the pet comes to like the ones it
 * enjoys, as it does anything else.
 */

const MINUTE = 60;

/** One kind of animal: where it lives, how it roams, and what the pet does with it. */
interface AnimalKind {
  /** The start of each group's id: "rabbits" → "rabbits-1". */
  readonly id: string;
  /** What it's called: the pet spots "the rabbits". The 3D scene draws it by this name. */
  readonly name: string;
  readonly biome: Biome;
  /** How many groups (or lone animals) roam the planet. */
  readonly groups: number;
  /** Walking pace, metres a second. */
  readonly speed: number;
  /** How long it stops at each stop, seconds. */
  readonly pauseSeconds: number;
  /** How many stops round its loop. */
  readonly stops: number;
  /** How far apart its stops are, metres. */
  readonly step: readonly [number, number];
  /** How far from the middle of its patch it wanders, metres. */
  readonly territory: number;
  readonly action: ActionDef;
}

/**
 * Every kind of animal. Their actions' ids are the words visitors use for them ("pet a cat",
 * "look for crabs"), so suggestions and wishes about them mean these.
 */
export const ANIMAL_KINDS: readonly AnimalKind[] = [
  {
    id: "cat",
    name: "cat",
    biome: "town",
    groups: 3,
    speed: 0.5,
    pauseSeconds: 4 * MINUTE,
    stops: 6,
    step: [8, 16],
    territory: 24,
    action: {
      id: "pet-a-cat",
      label: "stroking a cat",
      durationSeconds: 10 * MINUTE,
      effects: { social: 22, fun: 6 },
      tags: ["social"],
    },
  },
  {
    id: "rabbits",
    name: "rabbits",
    biome: "forest",
    groups: 8,
    speed: 0.9,
    pauseSeconds: 2.5 * MINUTE,
    stops: 8,
    step: [12, 24],
    territory: 45,
    action: {
      id: "chase-the-rabbits",
      label: "chasing the rabbits",
      durationSeconds: 12 * MINUTE,
      effects: { fun: 22, social: 6, energy: -1.5 },
      tags: ["play"],
    },
  },
  {
    id: "deer",
    name: "deer",
    biome: "forest",
    groups: 5,
    speed: 0.6,
    pauseSeconds: 5 * MINUTE,
    stops: 8,
    step: [15, 28],
    territory: 55,
    action: {
      id: "watch-the-deer",
      label: "watching the deer",
      durationSeconds: 15 * MINUTE,
      // Sitting quietly while they graze: a rest of sorts, and something to see.
      effects: { fun: 10, social: 8, energy: 1 },
      tags: ["explore", "rest"],
    },
  },
  {
    id: "crabs",
    name: "crabs",
    biome: "beach",
    groups: 4,
    speed: 0.25,
    pauseSeconds: 3 * MINUTE,
    stops: 6,
    step: [5, 10],
    territory: 20,
    action: {
      id: "look-for-crabs",
      label: "looking for crabs",
      durationSeconds: 12 * MINUTE,
      effects: { fun: 18, social: 4 },
      tags: ["explore", "play"],
    },
  },
  {
    id: "lizards",
    name: "lizards",
    biome: "desert",
    groups: 4,
    speed: 0.4,
    pauseSeconds: 7 * MINUTE,
    stops: 6,
    step: [10, 20],
    territory: 40,
    action: {
      id: "sunbathe-with-the-lizards",
      label: "sunbathing with the lizards",
      durationSeconds: 15 * MINUTE,
      effects: { energy: 4, fun: 8, social: 6 },
      tags: ["rest", "explore"],
    },
  },
  {
    id: "penguins",
    name: "penguins",
    biome: "snow",
    groups: 3,
    speed: 0.35,
    pauseSeconds: 4 * MINUTE,
    stops: 6,
    step: [10, 20],
    territory: 35,
    action: {
      id: "look-for-penguins",
      label: "waddling about with the penguins",
      durationSeconds: 15 * MINUTE,
      effects: { social: 20, fun: 14, energy: -1.5 },
      tags: ["social", "play"],
    },
  },
  {
    id: "fox",
    name: "fox",
    biome: "snow",
    groups: 3,
    speed: 0.7,
    pauseSeconds: 3.5 * MINUTE,
    stops: 7,
    step: [15, 28],
    territory: 50,
    action: {
      id: "befriend-a-fox",
      label: "making friends with a fox",
      durationSeconds: 12 * MINUTE,
      effects: { social: 22, fun: 6 },
      tags: ["social"],
    },
  },
];

/** The animals came with world 19. */
export const ANIMALS_ADDED_IN = 19;
/** Their own seed, so adding them didn't move a single tree, flower or patch of grass. */
const ANIMAL_SEED = 20261221;
/** Room kept between a stop and anything the pet uses, metres, so meeting there is clear. */
const STOP_ROOM = 3;
/** A leg may wind round things, but not this many times longer than going straight. */
const MOST_WINDING = 1.6;
/** How finely a leg is checked for staying in its biome, metres. */
const BIOME_CHECK = 2;

/**
 * The planet's roaming animals, laid out on `world` (everything else already placed): each
 * group a loop of stops through its biome, legs that go round trees and rocks and stay in
 * the biome, stops clear of the long grass (where they'd be hidden) and of anything else the
 * pet uses.
 */
export function layOutAnimals(
  world: World,
  biomes: BiomeMap,
  meadows: readonly Meadow[],
): WorldObject[] {
  const rng = createRng(ANIMAL_SEED);
  const animals: WorldObject[] = [];
  const goodStop = (p: Point, biome: Biome) =>
    biomes.at(p) === biome &&
    isWalkable(world, p) &&
    !meadows.some((m) => distance(m.at, p) < m.radius + 1) &&
    ![...world.objects, ...animals].some((o) => distance(o.position, p) < STOP_ROOM);
  for (const kind of ANIMAL_KINDS) {
    for (let group = 0; group < kind.groups; group++) {
      const legs = loopFor(kind, world, rng, (p) => goodStop(p, kind.biome), biomes);
      const first = legs?.[0]?.[0];
      if (!legs || !first) continue;
      animals.push({
        id: `${kind.id}-${(group + 1).toString()}`,
        name: kind.name,
        position: first,
        actions: [kind.action],
        roams: { legs, speed: kind.speed, pauseSeconds: kind.pauseSeconds },
        addedIn: ANIMALS_ADDED_IN,
      });
    }
  }
  return animals;
}

/** A loop of stops for one group, or null if none could be found. */
function loopFor(
  kind: AnimalKind,
  world: World,
  rng: Rng,
  goodStop: (p: Point) => boolean,
  biomes: BiomeMap,
): Point[][] | null {
  for (let attempt = 0; attempt < 40; attempt++) {
    const centre = somewhere(rng, world.radius, goodStop);
    if (!centre) return null;
    const stops = [centre];
    const legs: Point[][] = [];
    for (let tries = 0; tries < 60 * kind.stops && stops.length < kind.stops; tries++) {
      const from = stops.at(-1) ?? centre;
      const to = travel(from, rng.next() * Math.PI * 2, randomBetween(rng, ...kind.step));
      if (distance(to, centre) > kind.territory || !goodStop(to)) continue;
      if (stops.some((s) => distance(s, to) < kind.step[0] * 0.6)) continue;
      const leg = legBetween(world, from, to, kind.biome, biomes);
      if (!leg) continue;
      legs.push(leg);
      stops.push(to);
    }
    const last = stops.at(-1);
    const home = last ? legBetween(world, last, centre, kind.biome, biomes) : null;
    if (stops.length === kind.stops && home) return [...legs, home];
  }
  return null;
}

/** A random spot that passes `ok`, or null. */
function somewhere(rng: Rng, radius: number, ok: (p: Point) => boolean): Point | null {
  for (let i = 0; i < 4000; i++) {
    const p = randomPoint(rng, radius);
    if (ok(p)) return p;
  }
  return null;
}

/**
 * One leg: from a stop (included) along the way round things to the next (not included, as
 * it starts the next leg), or null if there's no good way: none at all, too winding, or
 * straying out of the biome.
 */
function legBetween(
  world: World,
  from: Point,
  to: Point,
  biome: Biome,
  biomes: BiomeMap,
): Point[] | null {
  const route = routeTo(world, from, to);
  if (!route || route.length > distance(from, to) * MOST_WINDING) return null;
  const points = [from, ...route.waypoints];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] ?? from;
    const b = points[i] ?? to;
    // (A search that gave up heads straight there: not good enough for a trail.)
    if (!lineIsClear(world, a, b)) return null;
    const steps = Math.max(1, Math.ceil(distance(a, b) / BIOME_CHECK));
    for (let s = 1; s <= steps; s++) {
      if (biomes.at(between(a, b, s / steps)) !== biome) return null;
    }
  }
  return points.slice(0, -1);
}
