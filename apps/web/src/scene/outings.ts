import { bearing, distance, travel, type Point, type Water } from "@wubbo/brain";

/*
 * Where things are drawn when the pet is out and about: its boat out on a lake, which way it
 * looks when it fishes, how far its sandcastle has got, and how brightly its campfire burns. Plain maths, no Three.js, so it
 * can be tested. The brain only knows the pet is "rowing from this bit of shore" or "camping
 * here": these are how that looks.
 */

/** How far out from the shore the boat pops into the water, metres. */
const LAUNCH_OUT = 1.4;
/** How wide a circle the boat rows round, as a share of the lake's radius. */
const ROWING_CIRCLE = 0.55;
/** How fast it goes round, radians a second: about a lap a minute and a half. */
const ROWING_SPEED = 0.07;
/** How long it takes to row out from the shore to the circle, seconds. */
const LAUNCH_SECONDS = 6;
/** How long it takes to turn from heading out to going round, seconds. */
const TURN_SECONDS = 3;

/** A spot on the planet and the compass bearing something there faces. */
export interface Pose {
  readonly position: Point;
  readonly facing: number;
}

/** The lake nearest `spot` (by its shore), or null if there's no water. */
export function nearestWater(spot: Point, waters: readonly Water[]): Water | null {
  let best: { water: Water; metres: number } | null = null;
  for (const water of waters) {
    const metres = distance(spot, water.at) - water.radius;
    if (!best || metres < best.metres) best = { water, metres };
  }
  return best?.water ?? null;
}

/**
 * The pet's boat, `seconds` into a trip that starts from `shore` (where it got in): it pops
 * into the water just out from the shore, rows straight out, turns, and goes slowly round a
 * circle, bow first.
 */
export function rowingBoat(lake: Water, shore: Point, seconds: number): Pose {
  const start = bearing(lake.at, shore);
  const circle = lake.radius * ROWING_CIRCLE;
  if (seconds < LAUNCH_SECONDS) {
    // Out from the shore towards the middle, easing in and out.
    const t = seconds / LAUNCH_SECONDS;
    const eased = t * t * (3 - 2 * t);
    const from = lake.radius - LAUNCH_OUT;
    const position = travel(lake.at, start, from + (circle - from) * eased);
    return { position, facing: bearing(position, lake.at) };
  }
  const angle = start + (seconds - LAUNCH_SECONDS) * ROWING_SPEED;
  const position = travel(lake.at, angle, circle);
  // Bow along the circle: a quarter turn on from heading in to the middle, eased round from
  // heading in just after the launch.
  const turned = Math.min(1, (seconds - LAUNCH_SECONDS) / TURN_SECONDS);
  return { position, facing: bearing(position, lake.at) - (Math.PI / 2) * turned };
}

/** How far out from the shore the pet swims, metres, round a little circle this big. */
const SWIM_OUT = 3;
const SWIM_CIRCLE = 1.2;
/** How fast it paddles round, radians a second: a lap every half a minute or so. */
const SWIM_SPEED = 0.22;
/** How long it takes to wade out from the shore to its circle, seconds. */
const WADE_SECONDS = 3;

/**
 * The pet swimming, `seconds` after it got in at `shore`: it wades out a few metres, then
 * paddles slowly round a little circle there, facing the way it's going.
 */
export function swimmingPose(lake: Water, shore: Point, seconds: number): Pose {
  const out = bearing(lake.at, shore);
  const middle = travel(lake.at, out, Math.max(lake.radius * 0.3, lake.radius - SWIM_OUT));
  const angle = out + Math.PI + seconds * SWIM_SPEED;
  const onCircle = travel(middle, angle, SWIM_CIRCLE);
  const tangent = bearing(onCircle, middle) - Math.PI / 2;
  if (seconds >= WADE_SECONDS) return { position: onCircle, facing: tangent };
  // Wading out: from the water's edge towards the circle, easing in.
  const t = seconds / WADE_SECONDS;
  const eased = t * t * (3 - 2 * t);
  const edge = travel(lake.at, out, lake.radius - 0.3);
  const position = travel(edge, bearing(edge, onCircle), distance(edge, onCircle) * eased);
  return { position, facing: bearing(position, onCircle) };
}

/** Which way to look when fishing at `spot`: at the nearest lake, or null if there isn't one. */
export function fishingFacing(spot: Point, waters: readonly Water[]): number | null {
  const nearest = nearestWater(spot, waters);
  return nearest ? bearing(spot, nearest.at) : null;
}

/**
 * Building a sandcastle, the pet sits at the water's edge with its back to the lake, scooping
 * damp sand and patting the castle up on the beach in front of it: the bearing it faces.
 */
export function sandcastleFacing(spot: Point, waters: readonly Water[]): number | null {
  const towardsWater = fishingFacing(spot, waters);
  return towardsWater === null ? null : towardsWater + Math.PI;
}

/**
 * How far along the sandcastle is, 0 (a heap of sand) to 1 (towers, a flag and a moat), with
 * `remaining` seconds of building it for `total` left. It's finished a little before the pet
 * is, so there's a moment to admire it.
 */
export function sandcastleBuilt(remaining: number, total: number): number {
  if (total <= 0) return 1;
  const done = 1 - remaining / total;
  return Math.min(1, Math.max(0, done / 0.9));
}

/**
 * How brightly the campfire burns, 0 to 1, with `remaining` seconds of a night's sleep of
 * `total` left: bright when the pet beds down, embers by morning.
 */
export function campfireStrength(remaining: number, total: number): number {
  const left = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0;
  return 0.12 + 0.88 * left ** 0.7;
}
