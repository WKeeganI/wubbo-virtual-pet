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
