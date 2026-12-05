import { isWalkable, lineIsClear, travel, type Point, type World } from "@wubbo/brain";

/*
 * Where a visitor starts: a few steps from Wubbo, on open ground, with nothing between you
 * and him, so the first thing you see is him. Also where "Take me to Wubbo" puts you.
 */

/** How far from the pet you start, metres: near, then a little further if that's blocked. */
const DISTANCES = [4, 6, 8, 11];
/** How many directions round the pet are tried at each distance. */
const DIRECTIONS = 16;

/**
 * A spot near `pet` where you can stand and see it: tried at increasing distances, all the
 * way round (starting from `preferred`, a compass bearing from the pet). Falls back to a
 * spot `DISTANCES[0]` metres north of the pet if nowhere better turns up.
 */
export function startSpotNear(world: World, pet: Point, preferred = 0): Point {
  for (const metres of DISTANCES) {
    for (let i = 0; i < DIRECTIONS; i++) {
      // Alternate either side of the preferred direction: 0, +1, -1, +2, -2…
      const step = Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1);
      const heading = preferred + (step * Math.PI * 2) / DIRECTIONS;
      const spot = travel(pet, heading, metres);
      if (isWalkable(world, spot) && lineIsClear(world, spot, pet)) return spot;
    }
  }
  return travel(pet, 0, DISTANCES[0] ?? 4);
}
