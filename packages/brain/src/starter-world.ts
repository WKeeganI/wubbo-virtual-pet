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
import { distanceToObstacle } from "./paths.ts";
import { cellAt, createSphereGrid, neighboursOf } from "./sphere-grid.ts";
import { createRng, randomBetween } from "./rng.ts";
import type { Meadow, Obstacle, World, WorldObject } from "./world.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** Bump this whenever the layout changes: saved pets in an older layout move to the new one. */
export const STARTER_WORLD_VERSION = 5;

/** The planet's radius: about 630 m round. */
export const PLANET_RADIUS = 100;
/**
 * How many times more ground there is than on the first round planet (20 m), whose numbers
 * of groves, bushes and so on are scaled up by this to keep the wilds as full.
 */
const AREA = (PLANET_RADIUS / 20) ** 2;
/** Fixed, so the garden comes out the same every time. */
const LAYOUT_SEED = 20261203;

/**
 * Home: the clearing in the middle of the garden, where a newborn pet starts. Everything the
 * pet uses is laid out around it; the rest of the planet is wild woods and meadows.
 */
export const HOME: Point = pointAt(PLANET_RADIUS, 0.35, 0);

/** How much further apart things are than in the old flat garden, which they're laid out from. */
const SPREAD = 1.3;
/** A spot laid out from home: metres east and south of it in the old flat garden's terms. */
const fromHome = (east: number, south: number): Point =>
  offset(HOME, east * SPREAD, -south * SPREAD);

/**
 * Where everything the pet uses sits. Each building's object is just outside its door: the
 * pet walks to the door and goes in. The buildings themselves are obstacles, behind it.
 */
const OBJECTS: readonly WorldObject[] = [
  {
    id: "house",
    name: "house",
    position: fromHome(-15, -12),
    actions: [
      {
        id: "nap",
        label: "napping in the house",
        durationSeconds: 45 * MINUTE,
        // A daytime pick-me-up. A proper sleep is still what a tired pet wants at night
        // (see bedtimePull in tuning.ts).
        effects: { energy: 12 },
        tags: ["rest"],
      },
      {
        id: "sleep",
        label: "sleeping in the house",
        // A night's sleep: 8 hours, about +80 energy net of what drains while asleep.
        // Pulled towards night and pushed away by day (bedtimePull in tuning.ts).
        durationSeconds: 8 * HOUR,
        effects: { energy: 120 },
        tags: ["rest"],
      },
    ],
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
    id: "shed",
    name: "shed",
    position: fromHome(15.4, 5),
    actions: [
      {
        id: "potter",
        label: "pottering about in the shed",
        durationSeconds: 20 * MINUTE,
        effects: { fun: 14, energy: -1 },
        tags: ["explore"],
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

/** The buildings: the house's door faces south, the shed's west. */
const BUILDINGS: readonly Obstacle[] = [
  building("house", Math.PI, 4, { halfWidth: 3, halfDepth: 2.6, height: 3.2 }),
  building("shed", (3 * Math.PI) / 2, 3.6, { halfWidth: 2, halfDepth: 2.2, height: 2.6 }),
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

/**
 * A natural-looking planet, the same every time: groves of trees with open meadows between,
 * bushes along their edges, rocks scattered about, lone trees in the wilds, clearings around
 * everything the pet uses and trails between them. The pet finds its way around all of it
 * (paths.ts), anywhere on the planet.
 */
function layOutPlanet(): Obstacle[] {
  const rng = createRng(LAYOUT_SEED);
  const placed = createPlacement();
  for (const b of BUILDINGS) placed.add(b);
  const open = (p: Point, margin: number) =>
    !inClearing(p, margin) && !onTrail(p, margin) && !nearBuilding(p, margin + 1);
  const tree = (p: Point): Obstacle => ({
    shape: "circle",
    kind: "tree",
    at: p,
    radius: randomBetween(rng, 0.3, 0.5),
    height: randomBetween(rng, 3.5, 6.5),
  });

  // Groves: clumps of trees all over the planet, each a different size.
  for (let g = 0; g < 16 * AREA; g++) {
    let centre = randomPoint(rng, PLANET_RADIUS);
    for (let attempt = 0; attempt < 30 && !open(centre, 3); attempt++) {
      centre = randomPoint(rng, PLANET_RADIUS);
    }
    const count = 4 + Math.floor(rng.next() * 6);
    const spread = randomBetween(rng, 2.5, 5);
    for (let i = 0; i < count * 3 && i < 40; i++) {
      const p = scatterAround(rng, centre, spread);
      if (!open(p, 0) || tooCloseTo(placed, p, 2.2)) continue;
      placed.add(tree(p));
    }
  }

  // Bushes, mostly near the groves; rocks anywhere.
  for (let i = 0, bushes = 0; i < 600 * AREA && bushes < 44 * AREA; i++) {
    const p = randomPoint(rng, PLANET_RADIUS);
    const nearTrees = placed.near(p).some((o) => o.kind === "tree" && distance(p, o.at) < 4.5);
    if ((!nearTrees && rng.next() < 0.7) || !open(p, 0) || tooCloseTo(placed, p, 1.8)) continue;
    placed.add({
      shape: "circle",
      kind: "bush",
      at: p,
      radius: randomBetween(rng, 0.45, 0.8),
      height: randomBetween(rng, 0.6, 1.1),
    });
    bushes++;
  }
  for (let i = 0, rocks = 0; i < 600 * AREA && rocks < 30 * AREA; i++) {
    const p = randomPoint(rng, PLANET_RADIUS);
    if (!open(p, -1) || tooCloseTo(placed, p, 1.6)) continue;
    const radius = randomBetween(rng, 0.3, 0.75);
    placed.add({ shape: "circle", kind: "rock", at: p, radius, height: radius * 0.9 });
    rocks++;
  }

  // Lone trees in the wilds, away from home.
  for (let i = 0, trees = 0; i < 3000 * AREA && trees < 70 * AREA; i++) {
    const p = randomPoint(rng, PLANET_RADIUS);
    if (distance(p, HOME) < 20 || !open(p, 0) || tooCloseTo(placed, p, 2.6)) continue;
    placed.add(tree(p));
    trees++;
  }
  return placed.all;
}

/** The long grass has its own seed, so adding it didn't move a single tree. */
const MEADOW_SEED = 20261204;
const MEADOWS = Math.round(7 * AREA * 0.7);

/**
 * Patches of long grass for the pet to hide in: in the open between the groves, clear of the
 * things the pet uses (so they stay easy to see) and of each other. A tree or bush in one is
 * fine; a patch that's mostly trees isn't.
 */
function layOutMeadows(obstacles: readonly Obstacle[]): Meadow[] {
  const rng = createRng(MEADOW_SEED);
  const placed = createPlacement();
  for (const o of obstacles) placed.add(o);
  const meadows: Meadow[] = [];
  for (let attempt = 0; attempt < 600 * AREA && meadows.length < MEADOWS; attempt++) {
    const radius = randomBetween(rng, 3.5, 5.5);
    const p = randomPoint(rng, PLANET_RADIUS);
    const crowded =
      placed.near(p).filter((o) => o.shape === "circle" && distance(p, o.at) < radius).length > 2;
    if (
      crowded ||
      inClearing(p, radius * 0.8) ||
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
let obstacles: readonly Obstacle[] | null = null;
let meadows: readonly Meadow[] | null = null;

/**
 * A small planet with the basics: a house to sleep in, food, a ball, a pond, a tree full of
 * birds and a shed to potter about in, among groves, bushes, rocks and long grass to hide in.
 */
export function createStarterWorld(): World {
  obstacles ??= layOutPlanet();
  meadows ??= layOutMeadows(obstacles);
  return {
    version: STARTER_WORLD_VERSION,
    radius: PLANET_RADIUS,
    objects: OBJECTS,
    obstacles,
    meadows,
    freeActions: [
      {
        id: "wander",
        label: "wandering around",
        where: "anywhere",
        durationSeconds: 10 * MINUTE,
        // A pastime: it restores nothing, so the pet only wanders when it feels like it
        // (curiosity) or is bored of sitting. Fun comes from the ball, the birds and the pond.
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
    ],
  };
}
