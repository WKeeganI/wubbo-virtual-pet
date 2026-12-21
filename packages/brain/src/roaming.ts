import { bearingAlong, between, distance, type Point } from "./planet.ts";
import type { Roaming, WorldObject } from "./world.ts";

/*
 * Animals roaming their biomes. Each goes round a fixed loop of stops (`Roaming`), so where it
 * is at any moment comes from the clock alone: the brain and the 3D scene work it out the same
 * way, every visitor sees the rabbits in the same place, and nothing about them is saved or
 * ticked. The pet goes to meet them at a stop near where they are.
 *
 * A loop is also a trail: a path round trees, rocks and buildings, measured in metres from its
 * first stop (`along`). The scene keeps a group on its trail, so going to meet the pet, or
 * catching up after, it walks the trail and never cuts through anything.
 */

/** Where a roaming animal is at a moment, which way it faces, and whether it's on the move. */
export interface Whereabouts {
  readonly position: Point;
  /** Compass bearing it faces (radians clockwise from north). */
  readonly heading: number;
  /** Walking a leg, rather than stopped at a stop. */
  readonly moving: boolean;
  /** The stop it's at, or the one it set off from. */
  readonly stop: number;
  /** How far along its trail it is, metres from the first stop. */
  readonly along: number;
}

/** A loop measured once: its points in order and how far along the trail each is. */
interface Measured {
  /** Every point round the loop, in order (the first not repeated at the end). */
  readonly points: readonly Point[];
  /** How far along the trail each point is, metres. */
  readonly at: readonly number[];
  /** The whole way round, metres. */
  readonly length: number;
  /** How far along the trail each stop is. */
  readonly stops: readonly number[];
  /** How long each leg takes, stopping and walking, seconds. */
  readonly legSeconds: readonly number[];
  readonly loopSeconds: number;
}
const measured = new WeakMap<Roaming, Measured>();

function measure(roaming: Roaming): Measured {
  const known = measured.get(roaming);
  if (known) return known;
  const points = roaming.legs.flat();
  const at: number[] = [];
  let length = 0;
  points.forEach((p, i) => {
    at.push(length);
    length += distance(p, points[(i + 1) % points.length] ?? p);
  });
  const stops: number[] = [];
  let index = 0;
  for (const leg of roaming.legs) {
    stops.push(at[index] ?? 0);
    index += leg.length;
  }
  const legSeconds = stops.map((from, i) => {
    const to = i + 1 < stops.length ? (stops[i + 1] ?? length) : length;
    return roaming.pauseSeconds + (to - from) / roaming.speed;
  });
  const result = {
    points,
    at,
    length,
    stops,
    legSeconds,
    loopSeconds: legSeconds.reduce((a, b) => a + b, 0),
  };
  measured.set(roaming, result);
  return result;
}

/** How long one time round the loop takes, seconds. */
export function loopSeconds(roaming: Roaming): number {
  return measure(roaming).loopSeconds;
}

/** How far it is all the way round an animal's trail, metres. */
export function trailLength(roaming: Roaming): number {
  return measure(roaming).length;
}

/** Wraps a distance along a trail of `length` into 0 to `length`. */
function wrap(along: number, length: number): number {
  return length > 0 ? ((along % length) + length) % length : 0;
}

/**
 * The spot `along` metres round an animal's trail from its first stop, and the bearing of the
 * trail there (the way round it goes).
 */
export function trailAt(
  roaming: Roaming,
  along: number,
): { readonly position: Point; readonly heading: number } {
  const { points, at, length } = measure(roaming);
  const first = points[0] ?? { x: 0, y: 0, z: 0 };
  if (points.length < 2) return { position: first, heading: 0 };
  const s = wrap(along, length);
  // The segment it's on: the last point at or before `s` (a few dozen points, so a scan).
  let i = 0;
  while (i + 1 < points.length && (at[i + 1] ?? length) <= s) i++;
  const from = points[i] ?? first;
  const to = points[(i + 1) % points.length] ?? first;
  const start = at[i] ?? 0;
  const end = i + 1 < points.length ? (at[i + 1] ?? length) : length;
  const fraction = end > start ? (s - start) / (end - start) : 0;
  const position = between(from, to, fraction);
  // The bearing where it is, not where the segment began: near a pole they're far apart.
  return { position, heading: bearingAlong(position, from, to) };
}

/**
 * The shortest way round a trail from `from` to `to` (both metres along it): positive the way
 * the trail goes, negative back the other way.
 */
export function alongTo(roaming: Roaming, from: number, to: number): number {
  const { length } = measure(roaming);
  const ahead = wrap(to - from, length);
  return ahead <= length / 2 ? ahead : ahead - length;
}

/** How far along its trail each of an animal's stops is, metres. */
export function stopsAlong(roaming: Roaming): readonly number[] {
  return measure(roaming).stops;
}

/**
 * Where a roaming animal is at `nowMs` on the pet's clock: stopped at a stop for
 * `pauseSeconds`, then walking the leg to the next, round and round.
 */
export function whereAt(roaming: Roaming, nowMs: number): Whereabouts {
  const { stops, legSeconds, loopSeconds: loop, length } = measure(roaming);
  // `%` can be negative for negative input: this keeps it within one loop.
  let t = loop > 0 ? (((nowMs / 1000) % loop) + loop) % loop : 0;
  for (let i = 0; i < stops.length; i++) {
    const seconds = legSeconds[i] ?? 0;
    if (t >= seconds && i < stops.length - 1) {
      t -= seconds;
      continue;
    }
    const start = stops[i] ?? 0;
    const walked = Math.max(0, t - roaming.pauseSeconds) * roaming.speed;
    const end = i + 1 < stops.length ? (stops[i + 1] ?? length) : length;
    const along = wrap(Math.min(start + walked, end), length);
    const spot = trailAt(roaming, along);
    // Stopped at a stop, it faces the way it'll go next.
    const heading = walked > 0 ? spot.heading : trailAt(roaming, start).heading;
    return { position: spot.position, heading, moving: walked > 0, stop: i, along };
  }
  const spot = trailAt(roaming, 0);
  return { ...spot, moving: false, stop: 0, along: 0 };
}

/** When it gets to each stop, seconds into a loop (a loop starts at the first stop). */
function arrivals(roaming: Roaming): number[] {
  const { legSeconds } = measure(roaming);
  const at: number[] = [];
  let t = 0;
  for (const seconds of legSeconds) {
    at.push(t);
    t += seconds;
  }
  return at;
}

/**
 * How long from `nowMs` until it next sets off from stop `index`, seconds: still stopped
 * there, just what's left of its stop; otherwise until it's come round and stopped there.
 * (For the train: how long a passenger waits on the platform before it leaves.)
 */
export function untilLeaving(roaming: Roaming, index: number, nowMs: number): number {
  const loop = loopSeconds(roaming);
  if (loop <= 0) return 0;
  const leaves = (arrivals(roaming)[index] ?? 0) + roaming.pauseSeconds;
  const t = (((nowMs / 1000) % loop) + loop) % loop;
  return (((leaves - t) % loop) + loop) % loop;
}

/**
 * How long from setting off from stop `from` to getting to stop `to`, going on round the
 * loop (stopping at the stops between), seconds. To the same stop: once right round.
 */
export function secondsBetween(roaming: Roaming, from: number, to: number): number {
  const loop = loopSeconds(roaming);
  const at = arrivals(roaming);
  const leaves = (at[from] ?? 0) + roaming.pauseSeconds;
  const gets = at[to] ?? 0;
  const ahead = (((gets - leaves) % loop) + loop) % loop;
  return ahead > 0 ? ahead : loop - roaming.pauseSeconds;
}

/** The stops round an animal's loop, where it pauses: the places to meet it. */
export function stopsOf(roaming: Roaming): Point[] {
  return roaming.legs.flatMap((leg) => (leg[0] ? [leg[0]] : []));
}

/** Which of an animal's stops is nearest `point`, by its index. */
export function nearestStop(roaming: Roaming, point: Point): number {
  let best = 0;
  let bestMetres = Infinity;
  stopsOf(roaming).forEach((stop, i) => {
    const metres = distance(point, stop);
    if (metres < bestMetres) {
      best = i;
      bestMetres = metres;
    }
  });
  return best;
}

/**
 * Where the pet goes to see something: an object's own spot, or for an animal, the stop
 * nearest where it is at `nowMs` (it walks its trail to meet the pet there: the scene draws
 * that). Always one of a few fixed points, so the way there can be worked out once and
 * remembered.
 */
export function meetingPoint(object: WorldObject, nowMs: number): Point {
  if (!object.roams) return object.position;
  const here = whereAt(object.roams, nowMs).position;
  return stopsOf(object.roams)[nearestStop(object.roams, here)] ?? object.position;
}
