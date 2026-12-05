import {
  between,
  bearing,
  distance,
  distanceToArc,
  offset,
  pointAt,
  randomPoint,
  scatterAround,
  travel,
  type Point,
} from "./planet.ts";
import { createBiomeMap, type Biome } from "./biomes.ts";
import { distanceToObstacle } from "./paths.ts";
import { cellAt, createSphereGrid, neighboursOf } from "./sphere-grid.ts";
import { createRng, randomBetween, type Rng } from "./rng.ts";
import type { ActionDef, Meadow, Obstacle, World, WorldObject } from "./world.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/**
 * Bump this whenever the layout changes: saved pets in an older layout move to the new one.
 * (7 and 8 were a city planet, tried and reverted.)
 */
export const STARTER_WORLD_VERSION = 10;

/** The planet's radius: about 628 m round, room for its biomes. */
export const PLANET_RADIUS = 100;
/**
 * How many times more ground there is than on the first round planet (20 m), whose numbers
 * of groves, bushes and so on are scaled up by this to keep the wilds as full.
 */
const AREA = (PLANET_RADIUS / 20) ** 2;
/** Fixed, so the planet comes out the same every time. */
const LAYOUT_SEED = 20261203;

/**
 * Home: the clearing in the middle of town, where a newborn pet starts. Everything the pet
 * uses is laid out around it; the rest of the planet is its biomes (biomes.ts).
 */
export const HOME: Point = pointAt(PLANET_RADIUS, 0.35, 0);

/** How far the town reaches from home: room for everything the pet uses, and the cottages. */
const TOWN_RADIUS = 34;

/** The planet's biomes: snow at the poles, a town and a lake at home, forest, and a desert. */
export const STARTER_BIOMES = createBiomeMap({
  radius: PLANET_RADIUS,
  home: HOME,
  townRadius: TOWN_RADIUS,
});

/** How much further apart things are than in the old flat garden, which they're laid out from. */
const SPREAD = 1.3;
/** A spot laid out from home: metres east and south of it in the old flat garden's terms. */
const fromHome = (east: number, south: number): Point =>
  offset(HOME, east * SPREAD, -south * SPREAD);

/** Having a look around inside a building: something to do for fun, curious pets most. */
function exploreAction(label: string): ActionDef {
  return {
    id: "explore",
    label,
    durationSeconds: 20 * MINUTE,
    effects: { fun: 14, energy: -1 },
    tags: ["explore"],
  };
}

/**
 * Where everything the pet uses sits. Each building's object is just outside its door: the
 * pet walks to the door and goes in. The buildings themselves are obstacles, behind it.
 */
const OBJECTS: readonly WorldObject[] = [
  {
    id: "house",
    name: "house",
    position: fromHome(-15, -12),
    // Like any building, somewhere to have a look round. Wubbo sleeps wherever he is now:
    // camping and naps are free actions (createStarterWorld).
    actions: [exploreAction("having a look around the house")],
  },
  {
    id: "bowl",
    name: "food bowl",
    position: fromHome(-10, -9),
    actions: [
      {
        id: "eat",
        label: "eating from the bowl",
        durationSeconds: 6 * MINUTE,
        effects: { hunger: 45, hygiene: -3 },
        tags: ["food"],
      },
    ],
  },
  {
    id: "ball",
    name: "ball",
    position: fromHome(3, 6),
    actions: [
      {
        id: "play",
        label: "playing with the ball",
        durationSeconds: 15 * MINUTE,
        effects: { fun: 30, energy: -6, hygiene: -4 },
        tags: ["play"],
      },
    ],
  },
  {
    id: "pond",
    name: "pond",
    position: fromHome(9, 15),
    actions: [
      {
        id: "bathe",
        label: "splashing in the pond",
        durationSeconds: 10 * MINUTE,
        effects: { hygiene: 45, fun: 5, energy: -0.5 },
        tags: ["clean"],
      },
    ],
  },
  {
    id: "tree",
    name: "tree",
    position: fromHome(13, -12),
    actions: [
      {
        id: "chat",
        label: "chatting with the birds in the tree",
        durationSeconds: 12 * MINUTE,
        effects: { social: 30, fun: 4 },
        tags: ["social"],
      },
    ],
  },
  {
    id: "boat",
    name: "rowing boat",
    // Moored at the lake's shore, on the side facing town. The pet walks down to it and rows
    // out; the 3D scene draws the boat out on the water while it does.
    position: travel(
      STARTER_BIOMES.lake.at,
      bearing(STARTER_BIOMES.lake.at, HOME),
      STARTER_BIOMES.lake.radius + 1.2,
    ),
    actions: [
      {
        id: "row",
        label: "rowing about on the lake",
        durationSeconds: 25 * MINUTE,
        effects: { fun: 18, energy: -3 },
        tags: ["play", "explore"],
      },
    ],
  },
];

/** Where an object sits, by its id. */
function objectAt(id: string): Point {
  const object = OBJECTS.find((o) => o.id === id);
  if (!object) throw new Error(`The starter world has no ${id}`);
  return object.position;
}

/**
 * A building behind its door: its front faces `facing` (a compass bearing), and its middle is
 * `back` metres behind the door object.
 */
function building(
  kind: string,
  facing: number,
  back: number,
  size: { halfWidth: number; halfDepth: number; height: number },
): Obstacle {
  return {
    shape: "box",
    kind,
    at: travel(objectAt(kind), facing + Math.PI, back),
    facing,
    ...size,
  };
}

/** Wubbo's house, its door facing south. (The town's cottages are laid out with the rest.) */
const BUILDINGS: readonly Obstacle[] = [
  building("house", Math.PI, 4, { halfWidth: 3, halfDepth: 2.6, height: 3.2 }),
];

/** Open space kept around things: nothing grows here, so the garden reads clearly. */
const CLEARINGS: readonly { at: Point; radius: number }[] = [
  { at: HOME, radius: 6 }, // where the pet starts
  { at: objectAt("pond"), radius: 6 }, // the pond is drawn about 3.2 m across
  ...OBJECTS.map((o) => ({ at: o.position, radius: 4 })),
];

function inClearing(p: Point, margin: number): boolean {
  return CLEARINGS.some((c) => distance(p, c.at) < c.radius + margin);
}

/**
 * Trails: a gently bending path from home to each thing the pet uses. Nothing grows on them,
 * so everything is always reachable however the groves fall.
 */
const TRAIL_WIDTH = 1.8;

/** Each trail bends through a point to one side of the direct way, so it isn't a ruler line. */
const TRAILS: readonly (readonly [Point, Point, Point])[] = OBJECTS.map((o, i) => {
  const halfway = between(HOME, o.position, 0.5);
  const side = i % 2 === 0 ? 1 : -1;
  const bend = travel(
    halfway,
    bearing(halfway, o.position) + (side * Math.PI) / 2,
    distance(HOME, o.position) * 0.125,
  );
  return [HOME, bend, o.position] as const;
});

function onTrail(p: Point, margin: number): boolean {
  return TRAILS.some(
    ([start, bend, end]) =>
      distanceToArc(p, start, bend) < TRAIL_WIDTH + margin ||
      distanceToArc(p, bend, end) < TRAIL_WIDTH + margin,
  );
}

function nearBuilding(p: Point, margin: number): boolean {
  return BUILDINGS.some((b) => distanceToObstacle(b, p) < margin);
}

/**
 * What's been placed so far, sorted into buckets (the cells of a coarse grid, about 8 m
 * across), so "is anything too close?" only looks nearby: with thousands of trees, checking
 * every one each time would be slow.
 */
function createPlacement(): {
  readonly all: Obstacle[];
  add(o: Obstacle): void;
  near(p: Point): readonly Obstacle[];
} {
  const grid = createSphereGrid(PLANET_RADIUS, Math.round(((Math.PI / 2) * PLANET_RADIUS) / 8));
  const buckets = new Map<number, Obstacle[]>();
  const all: Obstacle[] = [];
  const around: number[] = [];
  return {
    all,
    add(o) {
      all.push(o);
      const cell = cellAt(grid, o.at);
      const list = buckets.get(cell);
      if (list) list.push(o);
      else buckets.set(cell, [o]);
    },
    // This bucket and the ones next to it: everything within about 8 m.
    near(p) {
      const cell = cellAt(grid, p);
      const found = [...(buckets.get(cell) ?? [])];
      for (const n of neighboursOf(grid, cell, around)) found.push(...(buckets.get(n) ?? []));
      return found;
    },
  };
}
type Placement = ReturnType<typeof createPlacement>;

function tooCloseTo(placed: Placement, p: Point, spacing: number): boolean {
  return placed.near(p).some((o) => o.shape === "circle" && distance(p, o.at) < spacing);
}

/** A random spot in one of `biomes` that passes `ok`, or null if none turns up in `tries`. */
function spotIn(
  rng: Rng,
  biomes: readonly Biome[],
  ok: (p: Point) => boolean,
  tries = 60,
): Point | null {
  for (let i = 0; i < tries; i++) {
    const p = randomPoint(rng, PLANET_RADIUS);
    if (biomes.includes(STARTER_BIOMES.at(p)) && ok(p)) return p;
  }
  return null;
}

/** About what share of the planet each biome covers, to scale how many things go in it. */
const SHARE = { forest: 0.6 } as const;

/**
 * The planet, the same every time, biome by biome:
 * - the lake, a round patch of water nothing stands in;
 * - the town: cottages round home with their doors facing it, a few trees and hedges;
 * - the forest: groves with open ground between, bushes along their edges, lone trees;
 * - palms on the beach, cacti in the desert, snowy pines in the snow, rocks here and there.
 * Clearings round everything the pet uses and trails between them stay open, so it can
 * always get about; the pet finds its way round the rest (paths.ts).
 */
function layOutPlanet(): { obstacles: Obstacle[]; doors: WorldObject[] } {
  const rng = createRng(LAYOUT_SEED);
  const placed = createPlacement();
  for (const b of BUILDINGS) placed.add(b);
  const { lake } = STARTER_BIOMES;
  // Not to be jumped over: a visitor shouldn't walk on water.
  placed.add({ shape: "circle", kind: "lake", at: lake.at, radius: lake.radius, height: 1.5 });

  const cottages: Obstacle[] = [];
  /** The cottages' doors: something to do inside each (see the cottage loop below). */
  const doors: WorldObject[] = [];
  const nearCottage = (p: Point, margin: number) =>
    cottages.some((c) => distanceToObstacle(c, p) < margin) ||
    doors.some((d) => distance(d.position, p) < margin + 2);
  const open = (p: Point, margin: number) =>
    !inClearing(p, margin) &&
    !onTrail(p, margin) &&
    !nearBuilding(p, margin + 1) &&
    !nearCottage(p, margin + 1);
  const circle = (kind: string, p: Point, radius: number, height: number): Obstacle => ({
    shape: "circle",
    kind,
    at: p,
    radius,
    height,
  });
  const tree = (p: Point) =>
    circle("tree", p, randomBetween(rng, 0.3, 0.5), randomBetween(rng, 3.5, 6.5));
  /**
   * Scatters up to `count` things in `biomes`, each made by `make`, `spacing` metres apart.
   * Spots are tried all over the planet, or from `near` for a biome too small to find that
   * way (the beach).
   */
  const scatter = (
    biomes: readonly Biome[],
    count: number,
    spacing: number,
    make: (p: Point) => Obstacle,
    near: () => Point = () => randomPoint(rng, PLANET_RADIUS),
  ) => {
    for (let i = 0, made = 0; i < count * 40 && made < count; i++) {
      const p = near();
      if (!biomes.includes(STARTER_BIOMES.at(p))) continue;
      if (!open(p, 0) || tooCloseTo(placed, p, spacing)) continue;
      placed.add(make(p));
      made++;
    }
  };
  /** Clumps of things round random centres in `biomes`, like a grove of trees. */
  const groves = (
    biomes: readonly Biome[],
    count: number,
    spacing: number,
    make: (p: Point) => Obstacle,
  ) => {
    for (let g = 0; g < count; g++) {
      const centre = spotIn(rng, biomes, (q) => open(q, 3), 30);
      if (!centre) continue;
      const size = 4 + Math.floor(rng.next() * 6);
      const spread = randomBetween(rng, 2.5, 5);
      for (let i = 0; i < size * 3 && i < 40; i++) {
        const p = scatterAround(rng, centre, spread);
        if (!biomes.includes(STARTER_BIOMES.at(p))) continue;
        if (!open(p, 0) || tooCloseTo(placed, p, spacing)) continue;
        placed.add(make(p));
      }
    }
  };

  // The town: cottages round home, a little way out, each facing home across the green.
  // Each has a door object just outside its front with something to do inside. The
  // cottage's kind is its door's id, which is how the 3D scene knows it's a building you
  // can walk into, and which door is whose.
  for (let attempt = 0; attempt < 200 && cottages.length < 10; attempt++) {
    const at = travel(HOME, rng.next() * Math.PI * 2, randomBetween(rng, 17, 31));
    if (STARTER_BIOMES.at(at) !== "town" || !open(at, 4.5)) continue;
    if (cottages.some((c) => distance(c.at, at) < 10)) continue;
    const id = `cottage-${(cottages.length + 1).toString()}`;
    const facing = bearing(at, HOME);
    const halfDepth = randomBetween(rng, 1.9, 2.4);
    const cottage: Obstacle = {
      shape: "box",
      kind: id,
      at,
      facing,
      halfWidth: randomBetween(rng, 2.2, 2.8),
      halfDepth,
      height: randomBetween(rng, 3.4, 4.2),
    };
    cottages.push(cottage);
    placed.add(cottage);
    doors.push({
      id,
      name: "cottage",
      // As far out as the house's door spot, so it's clearly clear of the wall.
      position: travel(at, facing, halfDepth + 1.2),
      actions: [exploreAction("having a look around a cottage")],
    });
  }
  scatter(["town"], 12, 4, tree);
  scatter(["town"], 18, 2, (p) =>
    circle("bush", p, randomBetween(rng, 0.45, 0.7), randomBetween(rng, 0.6, 0.9)),
  );

  // The forest: groves, bushes mostly near them, and lone trees between.
  groves(["forest"], Math.round(16 * AREA * SHARE.forest), 2.2, tree);
  for (let i = 0, bushes = 0; i < 600 * AREA && bushes < 44 * AREA * SHARE.forest; i++) {
    const p = randomPoint(rng, PLANET_RADIUS);
    if (STARTER_BIOMES.at(p) !== "forest") continue;
    const nearTrees = placed.near(p).some((o) => o.kind === "tree" && distance(p, o.at) < 4.5);
    if ((!nearTrees && rng.next() < 0.7) || !open(p, 0) || tooCloseTo(placed, p, 1.8)) continue;
    placed.add(circle("bush", p, randomBetween(rng, 0.45, 0.8), randomBetween(rng, 0.6, 1.1)));
    bushes++;
  }
  scatter(["forest"], Math.round(70 * AREA * SHARE.forest), 2.6, tree);

  // Palms on the beach; cacti across the desert; snowy pines, in clumps and alone.
  // Round the lake's shore, out to the edge of the sand.
  const onShore = () => travel(lake.at, rng.next() * Math.PI * 2, lake.radius + 1 + rng.next() * 8);
  scatter(["beach"], 14, 3.5, (p) => circle("palm", p, 0.25, randomBetween(rng, 5, 7)), onShore);
  scatter(["desert"], 9 * AREA, 4, (p) => circle("cactus", p, 0.35, randomBetween(rng, 1.6, 3)));
  groves(["snow"], 2 * AREA, 2.4, (p) => circle("snowpine", p, 0.35, randomBetween(rng, 4, 7)));
  scatter(["snow"], 4 * AREA, 3, (p) => circle("snowpine", p, 0.35, randomBetween(rng, 4, 7)));

  // Rocks everywhere but in town and the lake.
  scatter(["forest", "beach", "desert", "snow"], 30 * AREA, 1.6, (p) => {
    const radius = randomBetween(rng, 0.3, 0.75);
    return circle("rock", p, radius, radius * 0.9);
  });
  return { obstacles: placed.all, doors };
}

/** The long grass has its own seed, so adding it didn't move a single tree. */
const MEADOW_SEED = 20261204;
const MEADOWS = Math.round(7 * AREA * 0.7);

/**
 * Patches of long grass for the pet to hide in: in the open between the groves (and round the
 * edge of town), clear of the
 * things the pet uses (so they stay easy to see) and of each other. A tree or bush in one is
 * fine; a patch that's mostly trees isn't.
 */
function layOutMeadows(obstacles: readonly Obstacle[], doors: readonly WorldObject[]): Meadow[] {
  const rng = createRng(MEADOW_SEED);
  const placed = createPlacement();
  for (const o of obstacles) placed.add(o);
  const meadows: Meadow[] = [];
  for (let attempt = 0; attempt < 600 * AREA && meadows.length < MEADOWS; attempt++) {
    const radius = randomBetween(rng, 3.5, 5.5);
    const p = randomPoint(rng, PLANET_RADIUS);
    // Long grass grows in the forest's clearings and round the edge of town.
    const grassy = ["forest", "town"].includes(STARTER_BIOMES.at(p));
    const crowded =
      placed.near(p).filter((o) => o.shape === "circle" && distance(p, o.at) < radius).length > 2;
    if (
      !grassy ||
      crowded ||
      inClearing(p, radius * 0.8) ||
      doors.some((d) => distance(d.position, p) < radius + 2) ||
      nearBuilding(p, radius + 1) ||
      meadows.some((m) => distance(p, m.at) < m.radius + radius + 2) // few enough to check all
    ) {
      continue;
    }
    meadows.push({ at: p, radius });
  }
  return meadows;
}

/** Computed once: the layout never changes. */
let layout: { obstacles: readonly Obstacle[]; doors: readonly WorldObject[] } | null = null;
let meadows: readonly Meadow[] | null = null;

/**
 * A small planet with the basics in a town at home: food, a ball, a pond, a tree full of birds,
 * and a house and cottages to look round. Wubbo naps and camps for the night wherever it is.
 * Round the town: a lake to fish in with a beach, forest with long grass to hide in, a desert
 * on the far side and snow at the poles.
 */
export function createStarterWorld(): World {
  layout ??= layOutPlanet();
  meadows ??= layOutMeadows(layout.obstacles, layout.doors);
  const { lake } = STARTER_BIOMES;
  return {
    version: STARTER_WORLD_VERSION,
    radius: PLANET_RADIUS,
    objects: [...OBJECTS, ...layout.doors],
    obstacles: layout.obstacles,
    meadows,
    waters: [{ at: lake.at, radius: lake.radius }],
    freeActions: [
      {
        id: "wander",
        label: "wandering around",
        where: "anywhere",
        durationSeconds: 10 * MINUTE,
        // A pastime: it restores nothing, so the pet only wanders when it feels like it
        // (curiosity) or is bored of sitting. Fun comes from the ball, the birds, the pond,
        // the buildings and fishing.
        effects: {},
        tags: ["explore"],
      },
      {
        id: "sit",
        label: "sitting and watching the world",
        where: "here",
        durationSeconds: 5 * MINUTE,
        // Halves tiredness while sitting (decay is 4/h) but restores nothing; fun still drains.
        effects: { energy: 0.2 },
        tags: ["rest"],
      },
      {
        id: "hide",
        label: "hiding in the long grass",
        where: "long grass",
        durationSeconds: 20 * MINUTE,
        // A game of hide and seek. Like wandering, it's a pastime: it restores nothing, so the
        // pet hides when it feels like it (playful pets most), not to fix a need, and its fun
        // still runs down so the ball gets played too. Grass seeds get in its fur.
        effects: { hygiene: -3 },
        tags: ["play", "explore"],
      },
      {
        id: "sleep",
        label: "camping out for the night",
        where: "here",
        // A night's sleep, wherever the pet happens to be: it rolls out a sleeping bag and
        // lights a little fire. 8 hours, about +80 energy net of what drains while asleep.
        // Pulled towards night and pushed away by day (bedtimePull in tuning.ts).
        durationSeconds: 8 * HOUR,
        effects: { energy: 120 },
        tags: ["rest"],
      },
      {
        id: "nap",
        label: "curled up for a nap",
        where: "here",
        // A daytime pick-me-up, on the spot. A proper sleep is still what a tired pet wants
        // at night (see bedtimePull in tuning.ts).
        durationSeconds: 45 * MINUTE,
        effects: { energy: 12 },
        tags: ["rest"],
        // Settling down takes a little doing, as the walk to the house used to: without it a
        // content pet naps whenever it's bored of sitting.
        costsEffort: true,
      },
      {
        id: "fish",
        label: "fishing at the lake",
        where: "lakeside",
        // A calm afternoon at the water's edge: fun, and a nibble of what it catches.
        durationSeconds: 30 * MINUTE,
        effects: { fun: 14, hunger: 4, energy: -2 },
        tags: ["play", "food"],
        costsEffort: true,
      },
    ],
  };
}
