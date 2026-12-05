import { bearing, distance, travel, type Point, type Water } from "@wubbo/brain";

/*
 * Where things are drawn when the pet is out and about: the boat at its mooring or out on the
 * lake, which way the pet looks when it fishes, and how brightly its campfire burns. Plain
 * maths, no Three.js, so it can be tested. The brain only knows the pet is "at the boat" or
 * "camping here": these are how that looks.
 */

/** How far out from the shore the boat floats at its mooring, metres. */
const MOORED_OUT = 1.4;
/** How wide a circle the boat rows round, as a share of the lake's radius. */
const ROWING_CIRCLE = 0.55;
/** How fast it goes round, radians a second: about a lap a minute and a half. */
const ROWING_SPEED = 0.07;

/** A spot on the planet and the compass bearing something there faces. */
export interface Pose {
  readonly position: Point;
  readonly facing: number;
}

/** The boat tied up by its mooring on the shore, a little way out, its bow towards the lake. */
export function mooredBoat(lake: Water, mooring: Point): Pose {
  const out = bearing(lake.at, mooring);
  const position = travel(lake.at, out, lake.radius - MOORED_OUT);
  return { position, facing: bearing(position, lake.at) };
}

/**
 * The boat out on the lake, `seconds` into a trip: rowing slowly round a circle, starting
 * from the mooring's side, bow first.
 */
export function rowingBoat(lake: Water, mooring: Point, seconds: number): Pose {
  const start = bearing(lake.at, mooring);
  const angle = start + seconds * ROWING_SPEED;
  const position = travel(lake.at, angle, lake.radius * ROWING_CIRCLE);
  // Bow along the circle: a quarter turn on from the way out from the middle.
  const outward = bearing(position, lake.at) + Math.PI;
  return { position, facing: outward + Math.PI / 2 };
}

/** Which way to look when fishing at `spot`: at the nearest lake, or null if there isn't one. */
export function fishingFacing(spot: Point, waters: readonly Water[]): number | null {
  const nearest = waters
    .map((water) => ({ water, metres: distance(spot, water.at) - water.radius }))
    .sort((a, b) => a.metres - b.metres)[0];
  return nearest ? bearing(spot, nearest.water.at) : null;
}

/**
 * How brightly the campfire burns, 0 to 1, with `remaining` seconds of a night's sleep of
 * `total` left: bright when the pet beds down, embers by morning.
 */
export function campfireStrength(remaining: number, total: number): number {
  const left = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0;
  return 0.12 + 0.88 * left ** 0.7;
}
