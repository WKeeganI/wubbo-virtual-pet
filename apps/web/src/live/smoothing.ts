import { moveTowards, type Vec2 } from "@wubbo/brain";

/** Further than this from where the server says, and the pet just appears there. */
export const SNAP_DISTANCE = 4;

/**
 * The server sends the pet's position about once a second; drawn as-is it would hop.
 * Instead the drawn position walks towards the latest one, a little faster than the pet
 * walks so it never falls behind, and jumps if it's far off (e.g. after reconnecting).
 */
export function smoothPosition(
  shown: Vec2,
  target: Vec2,
  walkSpeed: number,
  dtSeconds: number,
): Vec2 {
  const dx = target.x - shown.x;
  const dz = target.z - shown.z;
  if (Math.hypot(dx, dz) > SNAP_DISTANCE) return target;
  return moveTowards(shown, target, walkSpeed * 1.25 * dtSeconds);
}
