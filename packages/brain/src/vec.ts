/**
 * A point on the ground, in metres. It uses x and z (not x and y) because the 3D world's
 * ground is the x/z plane, with y pointing up.
 */
export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** Moves from `from` towards `to` by at most `maxDistance`, stopping on arrival. */
export function moveTowards(from: Vec2, to: Vec2, maxDistance: number): Vec2 {
  const total = distance(from, to);
  if (total <= maxDistance) return to;
  const fraction = maxDistance / total;
  return { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction };
}
