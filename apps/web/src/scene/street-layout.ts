import {
  bearing,
  distance,
  distanceToObstacle,
  HALF_PATH,
  offset,
  streetCovers,
  type Obstacle,
  type Point,
  type World,
} from "@wubbo/brain";

export const STONE_WIDTH = 0.44;
export const STONE_DEPTH = 0.32;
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

/** Dress the world's lanes and posts without changing the route Wubbo sees. */
export function layOutStreets(world: World): StreetPlan {
  const town = world.biomes;
  if (!town || !world.streets?.length) return { stones: [], lamps: [], covers: () => false };
  const home = town.home;
  const lamps = world.obstacles.filter((o) => o.kind === "streetlamp");
  const onPath = streetCovers(world);
  const nearby = world.obstacles.filter((o) => distance(o.at, home) < town.townRadius + 5);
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
      if (!onPath(at, 0) || nearby.some((o) => distanceToObstacle(o, at) < 0.24)) continue;
      const facing = bearing(at, offset(home, east, north + 1));
      stones.push({ at, facing, border: !onPath(at, -0.28) });
    }
  }
  // Grass fans out from the roots, so allow the caller to ask for extra room.
  const covers = (at: Point, margin: number) =>
    onPath(at, margin) || lamps.some((l) => squared(at, l.at) < (0.23 + margin) ** 2);
  return { stones, lamps, covers };
}
