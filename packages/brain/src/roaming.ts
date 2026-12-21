import { bearing, between, distance, type Point } from "./planet.ts";
import type { Roaming, WorldObject } from "./world.ts";

/*
 * Animals roaming their biomes. Each goes round a fixed loop of stops (`Roaming`), so where it
 * is at any moment comes from the clock alone: the brain and the 3D scene work it out the same
 * way, every visitor sees the rabbits in the same place, and nothing about them is saved or
 * ticked. The pet goes to meet them at a stop near where they are.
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
}

/** Each leg's segments' lengths, worked out once per loop. */
interface Measured {
  readonly segments: readonly (readonly number[])[];
  readonly legSeconds: readonly number[];
  readonly loopSeconds: number;
}
const measured = new WeakMap<Roaming, Measured>();

function measure(roaming: Roaming): Measured {
  const known = measured.get(roaming);
  if (known) return known;
  const segments = roaming.legs.map((leg, i) => {
    // The last point of a leg leads to the next leg's first: its stop.
    const next = roaming.legs[(i + 1) % roaming.legs.length]?.[0];
    const points = next ? [...leg, next] : leg;
    return points.slice(1).map((p, j) => distance(points[j] ?? p, p));
  });
  const legSeconds = segments.map(
    (lengths) => roaming.pauseSeconds + lengths.reduce((a, b) => a + b, 0) / roaming.speed,
  );
  const result = { segments, legSeconds, loopSeconds: legSeconds.reduce((a, b) => a + b, 0) };
  measured.set(roaming, result);
  return result;
}

/** How long one time round the loop takes, seconds. */
export function loopSeconds(roaming: Roaming): number {
  return measure(roaming).loopSeconds;
}

/**
 * Where a roaming animal is at `nowMs` on the pet's clock: stopped at a stop for
 * `pauseSeconds`, then walking the leg to the next, round and round.
 */
export function whereAt(roaming: Roaming, nowMs: number): Whereabouts {
  const { segments, legSeconds, loopSeconds: loop } = measure(roaming);
  const first = roaming.legs[0]?.[0] ?? { x: 0, y: 0, z: 0 };
  if (loop <= 0) return { position: first, heading: 0, moving: false, stop: 0 };
  // `%` can be negative for negative input: this keeps it within one loop.
  let t = (((nowMs / 1000) % loop) + loop) % loop;
  for (let i = 0; i < roaming.legs.length; i++) {
    const leg = roaming.legs[i] ?? [];
    const next = roaming.legs[(i + 1) % roaming.legs.length]?.[0] ?? first;
    const points = [...leg, next];
    const seconds = legSeconds[i] ?? 0;
    if (t >= seconds) {
      t -= seconds;
      continue;
    }
    const stop = points[0] ?? first;
    const heading = bearing(stop, points[1] ?? next);
    if (t < roaming.pauseSeconds) return { position: stop, heading, moving: false, stop: i };
    let metres = (t - roaming.pauseSeconds) * roaming.speed;
    const lengths = segments[i] ?? [];
    for (let j = 0; j < lengths.length; j++) {
      const length = lengths[j] ?? 0;
      const from = points[j] ?? stop;
      const to = points[j + 1] ?? next;
      if (metres <= length || j === lengths.length - 1) {
        const fraction = length > 0 ? Math.min(1, metres / length) : 1;
        return {
          position: between(from, to, fraction),
          heading: bearing(from, to),
          moving: true,
          stop: i,
        };
      }
      metres -= length;
    }
  }
  return { position: first, heading: 0, moving: false, stop: 0 };
}

/** The stops round an animal's loop, where it pauses: the places to meet it. */
export function stopsOf(roaming: Roaming): Point[] {
  return roaming.legs.flatMap((leg) => (leg[0] ? [leg[0]] : []));
}

/**
 * Where the pet goes to see something: an object's own spot, or for an animal, the stop
 * nearest where it is at `nowMs` (it comes over to meet the pet there: the scene draws that).
 * Always one of a few fixed points, so the way there can be worked out once and remembered.
 */
export function meetingPoint(object: WorldObject, nowMs: number): Point {
  if (!object.roams) return object.position;
  const here = whereAt(object.roams, nowMs).position;
  let best = object.position;
  let bestMetres = Infinity;
  for (const stop of stopsOf(object.roams)) {
    const metres = distance(here, stop);
    if (metres < bestMetres) {
      best = stop;
      bestMetres = metres;
    }
  }
  return best;
}
