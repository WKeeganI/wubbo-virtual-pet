import type { Rng } from "./rng.ts";

/*
 * Maths for a small round planet.
 *
 * A `Point` is a place on the planet's surface, in metres from its centre: x, y and z, with
 * y pointing at the north pole. Every point on the surface is exactly the planet's radius
 * from the centre, so the radius travels with the point and functions don't need it passed
 * in. (The 3D scene can use a point as a position directly.)
 *
 * Distances are along the surface (a great circle, the shortest way round a ball), never
 * straight through the ground. Directions on the ground are compass bearings: radians
 * clockwise from north (0 north, π/2 east, π south, 3π/2 west), the same as on a map.
 */

/** A place on the planet's surface, in metres from its centre (y towards the north pole). */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Which way is up, north and east at a point: unit vectors. */
export interface Frame {
  readonly up: Point;
  readonly north: Point;
  readonly east: Point;
}

// Small vector helpers. Points and directions are both plain {x, y, z}.
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Point, b: Point): Point => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const lengthOf = (a: Point): number => Math.hypot(a.x, a.y, a.z);
/** The same direction, one unit long. (The zero vector stays zero.) */
export function normalise(a: Point): Point {
  const length = lengthOf(a);
  return length > 0 ? scale(a, 1 / length) : a;
}

/** The point on a planet of `radius` at a latitude and longitude, in radians. */
export function pointAt(radius: number, latitude: number, longitude: number): Point {
  const across = Math.cos(latitude) * radius;
  // Longitude grows eastwards, which (with y up and x at longitude 0) is towards -z.
  return {
    x: across * Math.cos(longitude),
    y: Math.sin(latitude) * radius,
    // `|| 0` turns -0 into 0: JSON can't keep the sign, so a saved -0 wouldn't round-trip.
    z: -across * Math.sin(longitude) || 0,
  };
}

/** The angle between two points, seen from the planet's centre: radians, 0 to π. */
export function angleBetween(a: Point, b: Point): number {
  // atan2 of |a×b| and a·b is accurate for tiny and near-opposite angles alike, where acos
  // of the dot product loses precision.
  return Math.atan2(lengthOf(cross(a, b)), dot(a, b));
}

/** How far it is from one point to another along the surface, metres. */
export function distance(a: Point, b: Point): number {
  return angleBetween(a, b) * lengthOf(a);
}

/** Up, north and east at a point. At the poles, "north" is taken as towards longitude 0. */
export function frameAt(p: Point): Frame {
  const up = normalise(p);
  // East is at right angles to up and to the planet's axis. At a pole the axis and up line
  // up, so lean on longitude 0 (the x axis) instead.
  const axis =
    Math.abs(up.y) > 0.9999 ? { x: up.y > 0 ? -1 : 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const east = normalise(cross(axis, up));
  return { up, north: cross(up, east), east };
}

/** The direction on the ground for a compass bearing at a point: a unit vector. */
export function directionAt(p: Point, bearing: number): Point {
  const { north, east } = frameAt(p);
  return add(scale(north, Math.cos(bearing)), scale(east, Math.sin(bearing)));
}

/** The compass bearing from `from` to `to` (radians clockwise from north), or 0 if they're the same place. */
export function bearing(from: Point, to: Point): number {
  const { north, east, up } = frameAt(from);
  // The way to go is `to` with the "up" part taken away: its shadow on the ground at `from`.
  const along = sub(to, scale(up, dot(to, up)));
  if (lengthOf(along) < 1e-9) return 0;
  const angle = Math.atan2(dot(along, east), dot(along, north));
  return angle < 0 ? angle + Math.PI * 2 : angle;
}

/**
 * The compass bearing, at `at`, of the direction from `from` to `to`. A bearing only holds
 * where it's measured (near a pole, north swings right round in a few metres), so a direction
 * worked out in one place is carried to another with this, not by reusing its bearing.
 */
export function bearingAlong(at: Point, from: Point, to: Point): number {
  return bearing(at, add(at, sub(to, from)));
}

/** Where you end up walking `metres` from `from` on a compass bearing, along a great circle. */
export function travel(from: Point, heading: number, metres: number): Point {
  const radius = lengthOf(from);
  const angle = metres / radius;
  const direction = directionAt(from, heading);
  return add(scale(from, Math.cos(angle)), scale(direction, Math.sin(angle) * radius));
}

/** Where you end up `east` and `north` metres from a point (on the ground, along a great circle). */
export function offset(from: Point, east: number, north: number): Point {
  const metres = Math.hypot(east, north);
  return metres === 0 ? from : travel(from, Math.atan2(east, north), metres);
}

/**
 * Where `p` is seen from `origin`, as metres east and north along the ground: the reverse of
 * `offset`. Exact for the distance and bearing; a good map of the ground nearby (like a
 * street map around one spot) and stretched more the further away it is.
 */
export function localOffset(
  origin: Point,
  p: Point,
): { readonly east: number; readonly north: number } {
  const metres = distance(origin, p);
  const heading = bearing(origin, p);
  return { east: Math.sin(heading) * metres, north: Math.cos(heading) * metres };
}

/** The point `fraction` of the way from `a` to `b` along the surface (0 is `a`, 1 is `b`). */
export function between(a: Point, b: Point, fraction: number): Point {
  const angle = angleBetween(a, b);
  if (angle < 1e-12) return a;
  // Spherical interpolation ("slerp"): a blend of the two that stays on the surface.
  const sin = Math.sin(angle);
  const wa = Math.sin((1 - fraction) * angle) / sin;
  const wb = Math.sin(fraction * angle) / sin;
  return add(scale(a, wa), scale(b, wb));
}

/** Moves from `from` towards `to` by at most `metres` along the surface, stopping on arrival. */
export function moveTowards(from: Point, to: Point, metres: number): Point {
  const total = distance(from, to);
  if (total <= metres) return to;
  return between(from, to, metres / total);
}

/** A point anywhere on a planet of `radius`, every part of the surface equally likely. */
export function randomPoint(rng: Rng, radius: number): Point {
  // Picking height evenly (not latitude) spreads points evenly over a sphere; picking the
  // latitude evenly would bunch them up at the poles.
  const y = rng.next() * 2 - 1;
  const longitude = rng.next() * Math.PI * 2;
  const across = Math.sqrt(1 - y * y) * radius;
  return { x: across * Math.cos(longitude), y: y * radius, z: -across * Math.sin(longitude) || 0 };
}

/** A point near `centre`: most land close, a few further out (a natural clump). */
export function scatterAround(rng: Rng, centre: Point, spread: number): Point {
  const heading = rng.next() * Math.PI * 2;
  return travel(centre, heading, Math.sqrt(rng.next()) * spread);
}

/**
 * How far a point is from the stretch of great circle between `a` and `b` (the shortest way
 * from one to the other), metres along the surface.
 */
export function distanceToArc(p: Point, a: Point, b: Point): number {
  const radius = lengthOf(a);
  const normal = normalise(cross(a, b));
  if (lengthOf(normal) === 0) return Math.min(distance(p, a), distance(p, b));
  const up = normalise(p);
  // How far off the great circle `p` is, and the nearest point on that circle.
  const off = dot(up, normal);
  const foot = normalise(sub(up, scale(normal, off)));
  const onArc = Math.abs(angleBetween(a, foot) + angleBetween(foot, b) - angleBetween(a, b)) < 1e-9;
  if (onArc) return Math.abs(Math.asin(Math.min(1, Math.max(-1, off)))) * radius;
  return Math.min(distance(p, a), distance(p, b));
}
