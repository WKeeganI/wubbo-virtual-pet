import { createRng, randomBetween, type Rng } from "./rng.ts";
import type { Vec2 } from "./vec.ts";
import { islandRadius, type Meadow, type Obstacle, type World, type WorldObject } from "./world.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** Bump this whenever the layout changes: saved pets in an older layout move to the new one. */
export const STARTER_WORLD_VERSION = 3;

/** The pet's square: 48 m across. */
const HALF_SIZE = 24;
/** Fixed, so the garden comes out the same every time. */
const LAYOUT_SEED = 20261203;

/**
 * Where everything the pet uses sits. Each building's object is just outside its door: the
 * pet walks to the door and goes in. The buildings themselves are obstacles, behind it.
 */
const OBJECTS: readonly WorldObject[] = [
  {
    id: "house",
    name: "house",
    position: { x: -15, z: -12 },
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
    position: { x: -10, z: -9 },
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
    position: { x: 3, z: 6 },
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
    position: { x: 9, z: 15 },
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
    position: { x: 13, z: -12 },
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
    position: { x: 15.4, z: 5 },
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

/** The buildings: footprints behind their doors (the house's door faces south, the shed's west). */
const BUILDINGS: readonly Obstacle[] = [
  { shape: "box", kind: "house", x: -15, z: -16, halfWidth: 3, halfDepth: 2.6, height: 3.2 },
  { shape: "box", kind: "shed", x: 19, z: 5, halfWidth: 2.2, halfDepth: 2, height: 2.6 },
];

/** Open space kept around things: nothing grows here, so the garden reads clearly. */
const CLEARINGS: readonly { x: number; z: number; radius: number }[] = [
  { x: 0, z: 0, radius: 6 }, // the meadow in the middle, where the pet starts
  { x: 9, z: 15, radius: 6 }, // the pond (drawn about 3.2 m across)
  ...OBJECTS.map((o) => ({ ...o.position, radius: 4 })),
];

function inClearing(p: Vec2, margin: number): boolean {
  return CLEARINGS.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.radius + margin);
}

/**
 * Trails: a gently bending path from the meadow in the middle to each thing the pet uses.
 * Nothing grows on them, so everything is always reachable however the groves fall.
 */
const TRAIL_WIDTH = 1.8;

/** Distance from a point to the segment a→b. */
function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  const t =
    lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSquared));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

/** Each trail bends through a point to one side of the straight line, so it isn't a ruler line. */
const TRAILS: readonly (readonly [Vec2, Vec2, Vec2])[] = OBJECTS.map((o, i) => {
  const side = i % 2 === 0 ? 1 : -1;
  const mid = {
    x: o.position.x / 2 - (o.position.z / 2) * 0.25 * side,
    z: o.position.z / 2 + (o.position.x / 2) * 0.25 * side,
  };
  return [{ x: 0, z: 0 }, mid, o.position] as const;
});

function onTrail(p: Vec2, margin: number): boolean {
  return TRAILS.some(
    ([start, bend, end]) =>
      distanceToSegment(p, start, bend) < TRAIL_WIDTH + margin ||
      distanceToSegment(p, bend, end) < TRAIL_WIDTH + margin,
  );
}

function nearBuilding(p: Vec2, margin: number): boolean {
  return BUILDINGS.some(
    (b) =>
      b.shape === "box" &&
      Math.abs(p.x - b.x) < b.halfWidth + margin &&
      Math.abs(p.z - b.z) < b.halfDepth + margin,
  );
}

function tooCloseTo(placed: readonly Obstacle[], p: Vec2, spacing: number): boolean {
  return placed.some((o) => o.shape === "circle" && Math.hypot(p.x - o.x, p.z - o.z) < spacing);
}

/** A point roughly near `centre`: most land close, a few further out (a natural clump). */
function scatter(rng: Rng, centre: Vec2, spread: number): Vec2 {
  const angle = rng.next() * Math.PI * 2;
  const reach = Math.sqrt(rng.next()) * spread;
  return { x: centre.x + Math.cos(angle) * reach, z: centre.z + Math.sin(angle) * reach };
}

/**
 * A natural-looking garden, the same every time: groves of trees with open meadows between,
 * bushes along their edges, rocks scattered about, clearings around everything the pet uses,
 * and a forest beyond the edge of its square for visitors to explore. The pet finds its way
 * around all of it (paths.ts).
 */
function layOutGarden(): Obstacle[] {
  const rng = createRng(LAYOUT_SEED);
  const placed: Obstacle[] = [...BUILDINGS];
  const inside = (p: Vec2, margin: number) =>
    Math.abs(p.x) < HALF_SIZE - margin && Math.abs(p.z) < HALF_SIZE - margin;
  const tree = (p: Vec2): Obstacle => ({
    shape: "circle",
    kind: "tree",
    x: p.x,
    z: p.z,
    radius: randomBetween(rng, 0.3, 0.5),
    height: randomBetween(rng, 3.5, 6.5),
  });

  // Groves: a handful of clumps of trees, each a different size.
  const groves = 7;
  for (let g = 0; g < groves; g++) {
    let centre: Vec2 = { x: 0, z: 0 };
    for (let attempt = 0; attempt < 30; attempt++) {
      centre = {
        x: randomBetween(rng, -HALF_SIZE + 4, HALF_SIZE - 4),
        z: randomBetween(rng, -HALF_SIZE + 4, HALF_SIZE - 4),
      };
      if (!inClearing(centre, 3) && !nearBuilding(centre, 4)) break;
    }
    const count = 4 + Math.floor(rng.next() * 6);
    const spread = randomBetween(rng, 2.5, 5);
    for (let i = 0; i < count * 3 && i < 40; i++) {
      const p = scatter(rng, centre, spread);
      if (!inside(p, 1.5) || inClearing(p, 0) || onTrail(p, 0) || nearBuilding(p, 2)) continue;
      if (tooCloseTo(placed, p, 2.2)) continue;
      placed.push(tree(p));
    }
  }

  // Bushes, mostly near the groves; rocks anywhere.
  for (let i = 0, bushes = 0; i < 200 && bushes < 26; i++) {
    const p = {
      x: randomBetween(rng, -HALF_SIZE + 1, HALF_SIZE - 1),
      z: randomBetween(rng, -HALF_SIZE + 1, HALF_SIZE - 1),
    };
    const nearTrees = placed.some(
      (o) => o.kind === "tree" && Math.hypot(p.x - o.x, p.z - o.z) < 4.5,
    );
    if (
      (!nearTrees && rng.next() < 0.7) ||
      inClearing(p, 0) ||
      onTrail(p, 0) ||
      nearBuilding(p, 1.5)
    )
      continue;
    if (tooCloseTo(placed, p, 1.8)) continue;
    placed.push({
      shape: "circle",
      kind: "bush",
      x: p.x,
      z: p.z,
      radius: randomBetween(rng, 0.45, 0.8),
      height: randomBetween(rng, 0.6, 1.1),
    });
    bushes++;
  }
  for (let i = 0, rocks = 0; i < 200 && rocks < 18; i++) {
    const p = {
      x: randomBetween(rng, -HALF_SIZE + 1, HALF_SIZE - 1),
      z: randomBetween(rng, -HALF_SIZE + 1, HALF_SIZE - 1),
    };
    if (inClearing(p, -1) || onTrail(p, 0) || nearBuilding(p, 1.5) || tooCloseTo(placed, p, 1.6))
      continue;
    const radius = randomBetween(rng, 0.3, 0.75);
    placed.push({ shape: "circle", kind: "rock", x: p.x, z: p.z, radius, height: radius * 0.9 });
    rocks++;
  }

  // The forest beyond the pet's square, out to near the island's edge.
  const edge = islandRadius({ halfSize: HALF_SIZE }) - 1.5;
  for (let i = 0, trees = 0; i < 3000 && trees < 140; i++) {
    const p = { x: randomBetween(rng, -edge, edge), z: randomBetween(rng, -edge, edge) };
    if (Math.hypot(p.x, p.z) > edge || inside(p, -1)) continue;
    if (tooCloseTo(placed, p, 2.4)) continue;
    placed.push(tree(p));
    trees++;
  }
  return placed;
}

/** The long grass has its own seed, so adding it didn't move a single tree. */
const MEADOW_SEED = 20261204;
const MEADOWS = 5;

/**
 * Patches of long grass for the pet to hide in: in the open between the groves, clear of the
 * things the pet uses (so they stay easy to see) and of each other. A tree or bush in one is
 * fine; a patch that's mostly trees isn't.
 */
function layOutMeadows(placed: readonly Obstacle[]): Meadow[] {
  const rng = createRng(MEADOW_SEED);
  const meadows: Meadow[] = [];
  for (let attempt = 0; attempt < 400 && meadows.length < MEADOWS; attempt++) {
    const radius = randomBetween(rng, 3.5, 5.5);
    const reach = HALF_SIZE - radius - 1;
    const p = { x: randomBetween(rng, -reach, reach), z: randomBetween(rng, -reach, reach) };
    const crowded =
      placed.filter((o) => o.shape === "circle" && Math.hypot(p.x - o.x, p.z - o.z) < radius)
        .length > 2;
    if (
      crowded ||
      inClearing(p, radius * 0.8) ||
      nearBuilding(p, radius + 1) ||
      meadows.some((m) => Math.hypot(p.x - m.x, p.z - m.z) < m.radius + radius + 2)
    ) {
      continue;
    }
    meadows.push({ x: p.x, z: p.z, radius });
  }
  return meadows;
}

/** Computed once: the layout never changes. */
let obstacles: readonly Obstacle[] | null = null;
let meadows: readonly Meadow[] | null = null;

/**
 * A natural garden with the basics: a house to sleep in, food, a ball, a pond, a tree full of
 * birds and a shed to potter about in, among groves, bushes, rocks and long grass to hide in.
 */
export function createStarterWorld(): World {
  obstacles ??= layOutGarden();
  meadows ??= layOutMeadows(obstacles);
  return {
    version: STARTER_WORLD_VERSION,
    halfSize: HALF_SIZE,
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
