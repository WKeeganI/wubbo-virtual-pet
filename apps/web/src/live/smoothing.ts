import { distance, moveTowards, type Point } from "@wubbo/brain";

/** Further than this from where the server says, and the pet just appears there. */
export const SNAP_DISTANCE = 4;

/**
 * The server sends the pet's position about once a second; drawn as-is it would hop.
 * Instead the drawn position walks towards the latest one, a little faster than the pet
 * walks so it never falls behind, and jumps if it's far off (e.g. after reconnecting).
 */
export function smoothPosition(
  shown: Point,
  target: Point,
  walkSpeed: number,
  dtSeconds: number,
): Point {
  if (distance(shown, target) > SNAP_DISTANCE) return target;
  return moveTowards(shown, target, walkSpeed * 1.25 * dtSeconds);
}
