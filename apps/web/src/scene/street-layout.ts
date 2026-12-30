import {
  bearing,
  between,
  distance,
  distanceToArc,
  distanceToObstacle,
  offset,
  railwayCovers,
  travel,
  type Obstacle,
  type Point,
  type World,
} from "@wubbo/brain";

export const STONE_WIDTH = 0.44;
export const STONE_DEPTH = 0.32;
const HALF_PATH = 1.05;
const SQUARE = 3.5;

interface Stone {
  readonly at: Point;
  readonly facing: number;
  readonly border: boolean;
}

export interface StreetPlan {
  readonly stones: readonly Stone[];
  readonly lamps: readonly Obstacle[];
  // A function property can be passed straight to the flower and grass generators.
  readonly covers: (at: Point, margin: number) => boolean;
}

const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** Pave from the town green to each doormat and the platform, sharing stretches already laid. */
export function layOutStreets(world: World): StreetPlan {
  const town = world.biomes;
  const empty = { stones: [], lamps: [], covers: () => false };
  if (!town) return empty;
  const home = town.home;
  const destinations = world.objects.filter((o) => o.name === "cottage" || o.id === "station-town");
  const stops = destinations
    .map((o) => o.position)
    .sort((a, b) => squared(a, home) - squared(b, home));
  if (!stops.length) return empty;

  const nearby = world.obstacles.filter((o) => distance(o.at, home) < town.townRadius + 5);
  const wild = world.objects.filter(
    (o) => !o.roams && !destinations.includes(o) && distance(o.position, home) < town.townRadius,
  );
  const meadows = world.meadows.filter((m) => distance(m.at, home) < town.townRadius);
  const railway = railwayCovers(world);
  const centre: Point[] = [home];
  const verges: Point[] = [];
  const blocked = (p: Point, room: number) =>
    nearby.some((o) => distanceToObstacle(o, p) < room) ||
    wild.some((o) => squared(p, o.position) < (room + 0.75) ** 2);

  function clear(from: Point, to: Point) {
    if (meadows.some((m) => distanceToArc(m.at, from, to) < 2.6)) return false;
    const steps = Math.ceil(distance(from, to) / 0.6);
    for (let i = 1; i < steps; i++) {
      if (blocked(between(from, to, i / steps), HALF_PATH)) return false;
    }
    return true;
  }
  function pave(start: Point, stop: Point) {
    const steps = Math.ceil(distance(start, stop) / 0.25);
    for (let i = 1; i <= steps; i++) {
      const p = between(start, stop, i / steps);
      centre.push(p);
      if (i % 4 !== 0 || i === steps) continue;
      for (const side of [-1, 1])
        verges.push(travel(p, bearing(p, stop) + (side * Math.PI) / 2, HALF_PATH + 0.62));
    }
  }
  for (const stop of stops) {
    // Join the nearest clear stretch. When the green itself has no straight way through,
    // try a dogleg on either side to keep the pet's hiding places grassy.
    const choices = centre
      .filter((_, i) => i % 4 === 0)
      .sort((a, b) => squared(a, stop) - squared(b, stop));
    const start = choices.find((from) => clear(from, stop));
    if (start) {
      pave(start, stop);
      continue;
    }
    const middle = between(home, stop, 0.5);
    const bend = [4, -4, 7, -7]
      .map((d) => travel(middle, bearing(middle, stop) + Math.PI / 2, d))
      .find((p) => clear(home, p) && clear(p, stop));
    if (bend) pave(home, bend);
    pave(bend ?? home, stop);
  }
  const onPath = (at: Point, margin: number) =>
    squared(home, at) < (SQUARE + margin) ** 2 ||
    (squared(home, at) < (town.townRadius + 3 + margin) ** 2 &&
      centre.some((p) => squared(at, p) < (HALF_PATH + margin) ** 2));

  const lamps: Obstacle[] = [];
  for (const at of verges) {
    if (onPath(at, 0.48) || lamps.some((l) => squared(l.at, at) < 7 ** 2)) continue;
    if (stops.some((s) => squared(s, at) < 2.7 ** 2) || blocked(at, 1.3) || railway(at, 1.1))
      continue;
    lamps.push({ shape: "circle", kind: "streetlamp", at, radius: 0.2, height: 3.1 });
  }

  // Stamp every lane onto the same staggered grid. At junctions a stone belongs to just
  // one cell, so overlapping lanes can't draw flickering layers of cobbles.
  const stones: Stone[] = [];
  const rows = Math.ceil((town.townRadius + HALF_PATH) / STONE_DEPTH);
  const columns = Math.ceil((town.townRadius + HALF_PATH) / STONE_WIDTH);
  for (let row = -rows; row <= rows; row++) {
    const north = row * STONE_DEPTH;
    for (let col = -columns; col <= columns; col++) {
      const east = (col + (row % 2) * 0.5) * STONE_WIDTH;
      const at = offset(home, east, north);
      if (!onPath(at, 0) || blocked(at, 0.24)) continue;
      const facing = bearing(at, offset(home, east, north + 1));
      stones.push({ at, facing, border: !onPath(at, -0.28) });
    }
  }
  // Grass fans out from the roots, so allow the caller to ask for extra room.
  const covers = (at: Point, margin: number) =>
    onPath(at, margin) || lamps.some((l) => squared(at, l.at) < (0.23 + margin) ** 2);
  return { stones, lamps, covers };
}
