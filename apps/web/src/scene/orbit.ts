/*
 * The landing view: the whole planet seen from space, turning slowly, before you swoop down
 * to Wubbo. Plain maths in the scene's coordinates (no Three.js), so it can be tested.
 *
 * The scene keeps the spot you'll land on at the top of the planet, at the origin, with the
 * planet's centre straight below. Circling that centre from above keeps the landing spot in
 * view the whole time.
 */

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** How far out the landing camera is, in planet radii from the centre. */
export const ORBIT_DISTANCE = 3;
/** How high above the planet's equator the camera looks down from, radians (about 55°). */
const ORBIT_ELEVATION = 0.96;
/** How fast the planet turns on its own, radians a second: once round in about two minutes. */
export const ORBIT_SPIN = 0.05;
/** How long the swoop down takes, seconds. */
export const SWOOP_SECONDS = 2.8;

/** How much of the screen's narrower side the planet should fill from space. */
const FILL = 0.78;

/**
 * How far out (in planet radii) the landing camera must be for the whole planet to fit the
 * screen, with a margin: further on a tall phone screen than on a wide one. Never closer than
 * `ORBIT_DISTANCE`.
 */
export function orbitDistance(fovDegrees: number, aspect: number): number {
  const vertical = (fovDegrees * Math.PI) / 180;
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
  const half = Math.min(vertical, horizontal) / 2;
  return Math.max(ORBIT_DISTANCE, 1 / Math.sin(half * FILL));
}

/**
 * Where the landing camera is, circling the planet (centre `(0, -radius, 0)`) at `angle`,
 * `distance` planet radii out.
 */
export function orbitPosition(radius: number, angle: number, distance = ORBIT_DISTANCE): Vec3 {
  const metres = radius * distance;
  const across = Math.cos(ORBIT_ELEVATION) * metres;
  return {
    x: Math.sin(angle) * across,
    y: -radius + Math.sin(ORBIT_ELEVATION) * metres,
    z: Math.cos(angle) * across,
  };
}

/** Slow at the start, quick in the middle, slow at the end: `t` from 0 to 1. */
export function easeInOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 4 * clamped ** 3 : 1 - (-2 * clamped + 2) ** 3 / 2;
}

/** Part way along the swoop from `from` to `to`: `t` from 0 (start) to 1 (landed), eased. */
export function swoopPosition(from: Vec3, to: Vec3, t: number): Vec3 {
  const k = easeInOut(t);
  return {
    x: from.x + (to.x - from.x) * k,
    y: from.y + (to.y - from.y) * k,
    z: from.z + (to.z - from.z) * k,
  };
}

/**
 * How far the fog reaches at a height above the ground: the walking fog (30 to 85 m) near
 * the ground, opening out to nothing from high up, so the whole planet shows from space and
 * the near view stays cheap.
 */
export function fogAt(height: number): { readonly near: number; readonly far: number } {
  const open = Math.min(1, Math.max(0, height / 120));
  return { near: 30 + open * 700, far: 85 + open * 1400 };
}
