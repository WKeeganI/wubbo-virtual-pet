import { angleBetween, lengthOf, type Point } from "@wubbo/brain";

/*
 * What's round the back of the planet. The renderer skips what's outside the camera's view,
 * but not what's hidden behind the planet itself: on a small round world that's often half
 * of everything. Things past the horizon are switched off, so they cost nothing.
 */

/**
 * Whether something standing at `at` (a planet point), up to `height` metres tall and
 * `reach` metres across from its middle, can be seen over the horizon from `eye` (a spot in
 * the planet's own coordinates: metres from its centre). Generous at the edges: popping in
 * late would show, drawing a little extra wouldn't.
 */
export function overHorizon(eye: Point, at: Point, height: number, reach: number): boolean {
  const radius = lengthOf(at);
  const fromCentre = lengthOf(eye);
  if (fromCentre <= radius) return true; // underground (or on the surface): don't hide anything
  // How far round the eye can see the ground, plus how far round the top of something this
  // tall still pokes up over it, plus its own size.
  const groundReach = Math.acos(radius / fromCentre);
  const topReach = Math.acos(radius / (radius + Math.max(0, height)));
  return angleBetween(eye, at) <= groundReach + topReach + reach / radius;
}

/** Something that may be hidden: where it stands, how tall and how wide it is. */
export interface Placed {
  readonly at: Point;
  readonly height: number;
  readonly reach: number;
}

/**
 * Which of `items` can be seen from `eye` (in the planet's own coordinates): over the
 * horizon and, if `maxDistance` is given, within that many metres (small things like
 * flowers aren't worth drawing from far off). Returns their indices, in order.
 */
export function visibleIndices(
  items: readonly Placed[],
  eye: Point,
  maxDistance = Infinity,
): number[] {
  const visible: number[] = [];
  items.forEach((item, i) => {
    const far = Math.hypot(item.at.x - eye.x, item.at.y - eye.y, item.at.z - eye.z);
    if (far - item.reach <= maxDistance && overHorizon(eye, item.at, item.height, item.reach)) {
      visible.push(i);
    }
  });
  return visible;
}
