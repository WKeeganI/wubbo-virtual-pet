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
import { layOutTown } from "./town-layout.ts";
import { layOutAnimals } from "./animals.ts";
import { layOutRailway } from "./railway.ts";
import { createBiomeMap, type Biome, type BiomeSpec } from "./biomes.ts";
import { distanceToObstacle } from "./paths.ts";
import { cellAt, createSphereGrid, neighboursOf } from "./sphere-grid.ts";
import { createRng, randomBetween, type Rng } from "./rng.ts";
import type { ActionDef, Meadow, Obstacle, World, WorldObject } from "./world.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
/**
 * A usual night's sleep, midnight to six, and the energy it brings back on top of what drains
 * meanwhile. A night that starts earlier or later lasts until morning all the same, with
 * energy to match (`asBedtime` in clock.ts).
 */
const NIGHT_SECONDS = 6 * HOUR;
const NIGHT_ENERGY = 102;

/**
 * Bump this whenever the layout changes: saved pets in an older layout move to the new one.
 * (7 and 8 were a city planet, tried and reverted.)
 */
export const STARTER_WORLD_VERSION = 22;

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

/** How the planet's biomes are laid out; the world carries it, for the weather. */
const BIOME_SPEC: BiomeSpec = { radius: PLANET_RADIUS, home: HOME, townRadius: TOWN_RADIUS };
/** The planet's biomes: snow at the poles, a town and a lake at home, forest, and a desert. */
export const STARTER_BIOMES = createBiomeMap(BIOME_SPEC);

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
 * A night indoors, out of the rain: only on offer while it's raining (on a fine night Wubbo
 * camps out wherever he is), and as restful as camping.
 */
const SLEEP_INDOORS: ActionDef = {
  id: "sleep",
  label: "sleeping in a cottage",
  // A usual night, midnight to six: it lasts until morning whenever it starts (asBedtime).
  durationSeconds: NIGHT_SECONDS,
  effects: { energy: NIGHT_ENERGY },
  tags: ["rest"],
  weather: "rain",
};

/**
 * The things that are one of a kind, laid out from home: the first cottage (where Wubbo once
 * lived; he has no home now, and sleeps wherever he is). Food, springs and bird trees are
 * scattered over the whole planet with the rest of the layout, and he spawns his own bowl,
 * ball, tub, umbrella and boat wherever he is (free actions), so he can roam. A building's
 * object is just outside its door: the pet walks to the door and goes in. The buildings
 * themselves are obstacles, behind it.
 */
const OBJECTS: readonly WorldObject[] = [
  {
    id: "cottage-0",
    name: "cottage",
    position: fromHome(-15, -12),
    actions: [exploreAction("having a look around a cottage"), SLEEP_INDOORS],
    sheltered: true,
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

/** The first cottage, its door facing south. (The town's others are laid out with the rest.) */
const BUILDINGS: readonly Obstacle[] = [
  building("cottage-0", Math.PI, 4, { halfWidth: 3, halfDepth: 2.6, height: 3.2 }),
];

/** Open space kept around things: nothing grows here, so the garden reads clearly. */
const CLEARINGS: readonly { at: Point; radius: number }[] = [
  { at: HOME, radius: 6 }, // where the pet starts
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

/** Eating something growing wild: a quick meal. */
const eating = (label: string): ActionDef => ({
  id: "eat",
  label,
  durationSeconds: 6 * MINUTE,
  effects: { hunger: 45, hygiene: -3 },
  tags: ["food"],
});
/** A wash in fresh water, and a bit of fun splashing about. */
const washing = (label: string, extra: ActionDef["effects"] = {}): ActionDef => ({
  id: "bathe",
  label,
  durationSeconds: 10 * MINUTE,
  effects: { hygiene: 45, fun: 5, energy: -0.5, ...extra },
  tags: ["clean"],
});

/**
 * The things Wubbo needs, growing or flowing wild all over the planet, so he can eat, wash and
 * find company wherever he roams: how many of each go in which biome. The snow and the desert
 * have few, so they're proper trips.
 */
const WILD_THINGS: readonly {
  readonly id: string;
  readonly name: string;
  readonly action: ActionDef;
  readonly counts: Partial<Record<Biome, number>>;
  /** Somewhere to shelter from the rain or snow. */
  readonly sheltered?: boolean;
}[] = [
  {
    id: "berries",
    name: "berry bush",
    action: eating("eating berries"),
    counts: { forest: 24, town: 2, beach: 4, snow: 3 },
  },
  {
    id: "cactus-fruit",
    name: "cactus fruit",
    action: eating("eating cactus fruit"),
    counts: { desert: 4 },
  },
  {
    id: "spring",
    name: "spring",
    action: washing("splashing in a spring"),
    counts: { forest: 12, town: 1 },
  },
  {
    id: "hot-spring",
    name: "hot spring",
    action: washing("soaking in a hot spring", { fun: 8, energy: 2 }),
    counts: { snow: 3 },
  },
  { id: "oasis", name: "oasis", action: washing("splashing in an oasis"), counts: { desert: 2 } },
  {
    id: "birds",
    name: "bird tree",
    action: {
      id: "chat",
      label: "chatting with the birds in a tree",
      durationSeconds: 12 * MINUTE,
      effects: { social: 30, fun: 4 },
      tags: ["social"],
    },
    counts: { forest: 14, town: 2, beach: 4, snow: 3 },
    // A big tree: somewhere to sit out a shower, chatting with the birds.
    sheltered: true,
  },
];
/** How far apart wild things are, metres: so each is a place of its own. */
const WILD_SPACING = 10;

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
function layOutPlanet(): { obstacles: Obstacle[]; objects: WorldObject[] } {
  const rng = createRng(LAYOUT_SEED);
  const placed = createPlacement();
  for (const b of BUILDINGS) placed.add(b);
  const { lakes } = STARTER_BIOMES;
  // Not to be jumped over: a visitor shouldn't walk on water.
  for (const lake of lakes) {
    placed.add({ shape: "circle", kind: "lake", at: lake.at, radius: lake.radius, height: 1.5 });
  }
  /** A spot round one of the lakes (picked at random, the bigger more often), `near` to `far` metres out from its edge. */
  const roundALake = (near: number, far: number) => {
    const total = lakes.reduce((sum, l) => sum + l.radius, 0);
    let pick = rng.next() * total;
    const lake = lakes.find((l) => (pick -= l.radius) < 0) ?? STARTER_BIOMES.lake;
    return travel(
      lake.at,
      rng.next() * Math.PI * 2,
      lake.radius + near + rng.next() * (far - near),
    );
  };

  const cottages: Obstacle[] = [];
  /** The cottages' doors: something to do inside each (see the cottage loop below). */
  const doors: WorldObject[] = [];
  /** The wild things (berries, springs, bird trees): clearings round each, like the doors. */
  const wild: WorldObject[] = [];
  const nearCottage = (p: Point, margin: number) =>
    cottages.some((c) => distanceToObstacle(c, p) < margin) ||
    doors.some((d) => distance(d.position, p) < margin + 2) ||
    wild.some((w) => distance(w.position, p) < margin + 2.5);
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
      // As far out as the first cottage's door spot, so it's clearly clear of the wall.
      position: travel(at, facing, halfDepth + 1.2),
      actions: [exploreAction("having a look around a cottage"), SLEEP_INDOORS],
      sheltered: true,
    });
  }
  // Wild things to eat, wash in and chat at, all over the planet, each in a clearing of its
  // own. The beaches are too small to find by chance, so their spots come from round the lakes.
  const aroundTheLake = () => roundALake(2, 8);
  for (const thing of WILD_THINGS) {
    for (const [biome, count] of Object.entries(thing.counts) as [Biome, number][]) {
      for (let made = 0, attempt = 0; made < count && attempt < 4000; attempt++) {
        const at = biome === "beach" ? aroundTheLake() : randomPoint(rng, PLANET_RADIUS);
        if (STARTER_BIOMES.at(at) !== biome || !open(at, 2.5)) continue;
        if (wild.some((w) => distance(w.position, at) < WILD_SPACING)) continue;
        wild.push({
          id: `${thing.id}-${(made + 1).toString()}-${biome}`,
          name: thing.name,
          position: at,
          actions: [thing.action],
          ...(thing.sheltered ? { sheltered: true } : {}),
        });
        made++;
      }
    }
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
  // Round the lakes' shores, out to the edge of the sand.
  const onShore = () => roundALake(1, 9);
  scatter(["beach"], 30, 3.5, (p) => circle("palm", p, 0.25, randomBetween(rng, 5, 7)), onShore);
  scatter(["desert"], 9 * AREA, 4, (p) => circle("cactus", p, 0.35, randomBetween(rng, 1.6, 3)));
  groves(["snow"], 2 * AREA, 2.4, (p) => circle("snowpine", p, 0.35, randomBetween(rng, 4, 7)));
  scatter(["snow"], 4 * AREA, 3, (p) => circle("snowpine", p, 0.35, randomBetween(rng, 4, 7)));

  // Rocks everywhere but in town and the lake.
  scatter(["forest", "beach", "desert", "snow"], 30 * AREA, 1.6, (p) => {
    const radius = randomBetween(rng, 0.3, 0.75);
    return circle("rock", p, radius, radius * 0.9);
  });
  const castle = addCastle(placed.all, [...doors, ...wild]);
  return { obstacles: castle.obstacles, objects: castle.objects };
}

/** Where the castle's door is: deep in the forest, south-east of town, far from everything. */
const CASTLE_DOOR = travel(HOME, (2 * Math.PI) / 3, 112);
/** Which way its front faces: back towards town, down its trail. */
const CASTLE_FACING = bearing(CASTLE_DOOR, HOME);
const CASTLE_SIZE = { halfWidth: 6, halfDepth: 5, height: 7.5 };
/** Room round the castle kept clear of trees and rocks, metres. */
const CASTLE_GROUNDS = 4;

/**
 * The castle in the deep forest (world 15), the first thing visitors wished for. It's added
 * after the rest of the planet is laid out, so not a tree elsewhere moves; whatever grew
 * where it stands, and on its grounds, is cleared. Exploring it is a treat, and on a wet night
 * it's somewhere dry to sleep (when it's close).
 */
function addCastle(
  obstacles: readonly Obstacle[],
  objects: readonly WorldObject[],
): { obstacles: Obstacle[]; objects: WorldObject[] } {
  const keep: Obstacle = {
    shape: "box",
    kind: "castle",
    at: travel(CASTLE_DOOR, CASTLE_FACING + Math.PI, CASTLE_SIZE.halfDepth + 1.2),
    facing: CASTLE_FACING,
    ...CASTLE_SIZE,
  };
  const grounds = Math.hypot(CASTLE_SIZE.halfWidth, CASTLE_SIZE.halfDepth) + CASTLE_GROUNDS;
  const onGrounds = (p: Point) =>
    distance(p, keep.at) < grounds || distance(p, CASTLE_DOOR) < CASTLE_GROUNDS + 2;
  const door: WorldObject = {
    id: "castle",
    name: "castle",
    position: CASTLE_DOOR,
    actions: [
      {
        id: "castle",
        label: "exploring the castle",
        durationSeconds: 30 * MINUTE,
        // Bigger than a cottage, with towers to climb: more fun, and a little tiring.
        effects: { fun: 24, energy: -1 },
        tags: ["explore", "play"],
      },
      { ...SLEEP_INDOORS, label: "sleeping in the castle" },
    ],
    sheltered: true,
    addedIn: 15,
  };
  return {
    obstacles: [...obstacles.filter((o) => !onGrounds(o.at)), keep],
    objects: [...objects.filter((o) => !onGrounds(o.position)), door],
  };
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
let layout: { obstacles: readonly Obstacle[]; objects: readonly WorldObject[] } | null = null;
let meadows: readonly Meadow[] | null = null;
let animals: readonly WorldObject[] | null = null;
let railway: ReturnType<typeof layOutRailway> | null = null;
let town: ReturnType<typeof layOutTown> | null = null;

/**
 * A small planet to roam: a town of cottages to look round, two lakes to row on, and berries,
 * springs and bird trees out in every biome (forest, beach, desert, snow). Wubbo has no home:
 * he spawns his bowl, ball and tub wherever he is, naps and camps for the night wherever he
 * is, and keeps setting off to explore somewhere new.
 */
export function createStarterWorld(): World {
  layout ??= layOutPlanet();
  meadows ??= layOutMeadows(layout.obstacles, layout.objects);
  const world = everythingButAnimals(layout, meadows);
  // The animals roam what's laid out (world 19), after the rest, so nothing else moved for them.
  animals ??= layOutAnimals(world, STARTER_BIOMES, meadows);
  const withAnimals = { ...world, objects: [...world.objects, ...animals] };
  // Then the railway (world 20): its track clears what stood on the line, and nothing else.
  railway ??= layOutRailway(withAnimals, STARTER_BIOMES, {
    home: HOME,
    castle: CASTLE_DOOR,
    radius: PLANET_RADIUS,
  });
  // Lay the lanes last so their lamps clear the platforms and leave the original world intact.
  const connected = { ...withAnimals, ...railway };
  town ??= layOutTown(connected);
  return { ...connected, ...town };
}

/** The world as it was laid out before the animals came. */
function everythingButAnimals(
  layout: { obstacles: readonly Obstacle[]; objects: readonly WorldObject[] },
  meadows: readonly Meadow[],
): World {
  return {
    version: STARTER_WORLD_VERSION,
    radius: PLANET_RADIUS,
    objects: [...OBJECTS, ...layout.objects],
    obstacles: layout.obstacles,
    meadows,
    waters: STARTER_BIOMES.lakes.map(({ at, radius }) => ({ at, radius })),
    biomes: BIOME_SPEC,
    freeActions: [
      {
        id: "wander",
        label: "wandering around",
        where: "anywhere",
        durationSeconds: 10 * MINUTE,
        // A pastime: it restores nothing, so the pet only wanders when it feels like it
        // (curiosity) or is bored of sitting. Fun comes from its ball, the birds, the springs,
        // the buildings, the lake and exploring.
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
        durationSeconds: 15 * MINUTE,
        // A game of hide and seek: a bit of fun, like its other games, so it's weighed like
        // them. (When it restored nothing, a liked game of hide and seek was never muted by
        // having had its fill, as the ball is, and a playful pet spent a quarter of its day
        // hidden in the grass.) Grass seeds get in its fur.
        effects: { fun: 10, hygiene: -3 },
        tags: ["play", "explore"],
      },
      {
        id: "sleep",
        label: "camping out for the night",
        where: "here",
        // A night's sleep, wherever the pet happens to be: it rolls out a sleeping bag and
        // lights a little fire. Only at bedtime, and until morning (`asBedtime`), pulled
        // towards bed as the evening draws on (bedtimePull in tuning.ts).
        durationSeconds: NIGHT_SECONDS,
        effects: { energy: NIGHT_ENERGY },
        tags: ["rest"],
        // Setting up camp takes a little doing. Without it, a pet that wakes before dawn with
        // nothing much to do would camp again just because nothing scored better.
        costsEffort: true,
      },
      // Rain where he is: he spawns his umbrella on the spot rather than trekking to a
      // cottage (a bed indoors only wins when one's close). The rain never puts him off
      // these (`weather`), as it does sitting or camping out in the open.
      {
        id: "umbrella",
        label: "sitting under its umbrella",
        where: "here",
        weather: "rain",
        openSkyOnly: true,
        durationSeconds: 20 * MINUTE,
        // Like sitting: a rest that restores nothing much, but dry. No effort (as sitting has
        // none), or he'd rather sit in the rain; he tires of it like anything else.
        effects: { energy: 0.3 },
        tags: ["rest"],
      },
      {
        id: "umbrella-sleep",
        label: "camping out under its umbrella",
        where: "here",
        weather: "rain",
        openSkyOnly: true,
        // A wet night's camp, its umbrella over the sleeping bag (a sleep: see sleepActionIds).
        durationSeconds: NIGHT_SECONDS,
        effects: { energy: NIGHT_ENERGY },
        tags: ["rest"],
        costsEffort: true,
      },
      {
        id: "nap",
        label: "having a nap",
        where: "here",
        // A daytime pick-me-up, on the spot. A proper sleep is still what a tired pet wants
        // at night (see bedtimePull in tuning.ts).
        durationSeconds: 45 * MINUTE,
        effects: { energy: 12 },
        tags: ["rest"],
        // Settling down takes a little doing, as a walk to a bed would: without it a
        // content pet naps whenever it's bored of sitting.
        costsEffort: true,
      },
      {
        id: "fish",
        label: "fishing at the lake",
        where: "lakeside",
        // A calm afternoon at the water's edge: fun, and a nibble of what it catches.
        durationSeconds: 30 * MINUTE,
        effects: { fun: 14, hunger: 4, energy: -1 },
        tags: ["play", "food"],
        costsEffort: true,
      },
      // Things Wubbo spawns where he is when he decides to use them: his bowl, his ball and
      // his tub. A little less good than the wild (a berry bush fills him more, a spring is
      // more fun), so he still goes to one when it's near, but never stranded without.
      {
        id: "eat",
        label: "eating from its bowl",
        where: "here",
        durationSeconds: 6 * MINUTE,
        effects: { hunger: 35, hygiene: -3 },
        tags: ["food"],
        costsEffort: true,
      },
      {
        id: "play",
        label: "playing with its ball",
        where: "here",
        durationSeconds: 15 * MINUTE,
        effects: { fun: 26, energy: -3, hygiene: -4 },
        tags: ["play"],
      },
      {
        id: "bathe",
        label: "having a bath in its tub",
        where: "here",
        durationSeconds: 10 * MINUTE,
        effects: { hygiene: 35, fun: 3, energy: -0.5 },
        tags: ["clean"],
        costsEffort: true,
      },
      // Games only the weather brings, which it never puts the pet off.
      {
        id: "puddles",
        label: "splashing in puddles",
        where: "here",
        weather: "rain",
        durationSeconds: 10 * MINUTE,
        effects: { fun: 20, hygiene: -6 },
        tags: ["play"],
      },
      {
        id: "snow",
        label: "playing in the snow",
        where: "here",
        weather: "snow",
        durationSeconds: 15 * MINUTE,
        effects: { fun: 24, energy: -2 },
        tags: ["play"],
      },
      {
        id: "swim",
        label: "swimming in the lake",
        where: "lakeside",
        // A wash and a bit of fun at once, for a pet down by the lake.
        durationSeconds: 15 * MINUTE,
        effects: { hygiene: 45, fun: 10, energy: -1.5 },
        tags: ["clean", "play"],
        costsEffort: true,
      },
      {
        id: "row",
        label: "rowing its boat on the lake",
        where: "lakeside",
        // Down to the shore of whichever lake is near, where his boat pops into the water and
        // he rows round (the 3D scene draws it). Any lake will do, so a trip to the big lake
        // is as good as one to the town's. A treat: more fun than his ball (which he has
        // everywhere), or he'd never bother. And a pastime, like hiding: no effort to set
        // off, or with his fun nearly always full (exploring tops it up) he never would.
        durationSeconds: 25 * MINUTE,
        effects: { fun: 30, energy: -1.5 },
        tags: ["play", "explore"],
      },
      {
        id: "sandcastle",
        label: "building a sandcastle",
        name: "sand just right for sandcastles",
        where: "lakeside",
        // Down on the beach by the water, where the sand's damp enough to hold its shape: a
        // castle with towers, built bucketful by bucketful (the 3D scene draws it rising). The
        // second wish come true (world 16). Lots of fun, and sandy fur. A pastime, like rowing:
        // no effort to set off.
        durationSeconds: 25 * MINUTE,
        effects: { fun: 30, energy: -1.5, hygiene: -4 },
        tags: ["play"],
        addedIn: 16,
      },
      {
        id: "journey",
        label: "setting off to explore",
        where: "afar",
        // Off somewhere new, away from where it's been lately (journeySpot in scoring.ts):
        // what keeps Wubbo roaming the planet rather than staying round one spot. Curious
        // pets most, but all pets like seeing somewhere new.
        durationSeconds: 15 * MINUTE,
        effects: { fun: 4, energy: -1 },
        tags: ["explore"],
      },
    ],
  };
}
