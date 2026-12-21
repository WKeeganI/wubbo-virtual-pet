import {
  bearing,
  directionAt,
  distance,
  dot,
  frameAt,
  lengthOf,
  normalise,
  scale,
  sub,
  travel,
  type PetState,
  type Point,
  type WorldObject,
} from "@wubbo/brain";

/**
 * Where the pet stands to use each kind of object (by name): how far back from its centre
 * (`standOff`) and how high (`lift`: sunk into a spring). The brain walks the pet to an
 * object's centre; this only changes where the blob is drawn.
 */
export const USE_SPOTS: Readonly<Record<string, { standOff: number; lift: number }>> = {
  "berry bush": { standOff: 0.95, lift: 0 },
  "cactus fruit": { standOff: 0.85, lift: 0 },
  // The pet goes in through the door (and out of sight): no stand-off.
  cottage: { standOff: 0, lift: 0 },
  // Stepping into the boat at the shore (it's then drawn out on the water: garden-scene.ts).
  "rowing boat": { standOff: 0, lift: 0 },
  spring: { standOff: 0, lift: -0.25 },
  "hot spring": { standOff: 0, lift: -0.3 },
  oasis: { standOff: 0, lift: -0.25 },
  "bird tree": { standOff: 1.3, lift: 0 },
  // Up on the platform, waiting for the train (its top is this high: railway.ts).
  "railway station": { standOff: 0, lift: 0.33 },
};
const DEFAULT_SPOT = { standOff: 0.8, lift: 0 };

export interface Placement {
  /** Where to draw the pet on the planet. */
  readonly position: Point;
  /** Height offset (e.g. lying on the bed). */
  readonly lift: number;
  /** Which way the pet faces: a unit direction along the ground. Pass it back next frame as `lastFacing`. */
  readonly facing: Point;
}

/**
 * A direction laid flat on the ground at a point: `direction` with any up-and-down part taken
 * away (as the pet moves round the planet, "flat" tilts with it). Falls back to north.
 */
export function alongGround(at: Point, direction: Point): Point {
  const { up, north } = frameAt(at);
  const flat = sub(direction, scale(up, dot(direction, up)));
  return lengthOf(flat) > 1e-9 ? normalise(flat) : north;
}

/** The way from one point to another along the ground, or null if they're the same place. */
function towards(from: Point, to: Point): Point | null {
  return distance(from, to) > 1e-6 ? directionAt(from, bearing(from, to)) : null;
}

/** The compass bearing of a direction along the ground at a point. */
function bearingOf(at: Point, direction: Point): number {
  const { north, east } = frameAt(at);
  return Math.atan2(dot(direction, east), dot(direction, north));
}

/**
 * Where to draw the pet when it's at `position` but not using anything: there, unless that's
 * inside an object it stands back from to use (the brain leaves it at the object's middle
 * once it's done, which would be in the tree's trunk). Then it's drawn at that same distance
 * back, on the side it was last drawn (`lastDrawn`), so it stays put rather than jumping in.
 */
export function clearOfObjects(
  position: Point,
  objects: readonly WorldObject[],
  lastDrawn: Point,
): Point {
  for (const object of objects) {
    // Roaming animals move about: nothing stands where their trail starts.
    if (object.roams) continue;
    const standOff = USE_SPOTS[object.name]?.standOff ?? 0;
    if (standOff <= 0 || distance(position, object.position) >= standOff) continue;
    const side =
      distance(lastDrawn, object.position) > 1e-3
        ? bearing(object.position, lastDrawn)
        : distance(position, object.position) > 1e-3
          ? bearing(object.position, position)
          : 0;
    return travel(object.position, side, standOff);
  }
  return position;
}

/**
 * Works out where and which way to draw the pet. With `around` (the world's objects and where
 * the pet was last drawn), it's never drawn inside an object it's finished with.
 */
export function placePet(
  state: PetState,
  lastFacing: Point,
  around?: { readonly objects: readonly WorldObject[]; readonly lastDrawn: Point },
): Placement {
  const { activity } = state;
  const position = around
    ? activity.kind === "performing" && activity.commitment.objectId !== null
      ? state.position
      : clearOfObjects(state.position, around.objects, around.lastDrawn)
    : state.position;
  const kept = alongGround(position, lastFacing);
  // On the way somewhere, before the last leg of the route (or heading nowhere in particular):
  // draw it where it is, facing the next waypoint.
  const enRoute = activity.kind === "moving" && activity.commitment.path.length > 1;
  if (activity.kind === "idle" || activity.commitment.objectId === null || enRoute) {
    const next =
      activity.kind === "moving"
        ? (activity.commitment.path[0] ?? activity.commitment.target)
        : null;
    return { position, lift: 0, facing: (next && towards(position, next)) ?? kept };
  }

  const { target, objectId } = activity.commitment;
  // By the object's name (several berry bushes stand the same way); the id will do if the
  // objects weren't given.
  const name = around?.objects.find((o) => o.id === objectId)?.name ?? objectId;
  const spot = USE_SPOTS[name] ?? DEFAULT_SPOT;
  // Stop `standOff` metres short of the object, on the side the pet came from; further away,
  // draw the pet where it is.
  const back = Math.max(spot.standOff, distance(position, target));
  const fromTarget =
    distance(position, target) > 1e-6
      ? bearing(target, position)
      : bearingOf(target, alongGround(target, scale(kept, -1)));
  // Further than the stand-off, it's exactly where the brain has it.
  const drawnAt =
    distance(position, target) >= spot.standOff
      ? position
      : back > 0
        ? travel(target, fromTarget, back)
        : target;
  return {
    position: drawnAt,
    lift: activity.kind === "performing" ? spot.lift : 0,
    facing: towards(drawnAt, target) ?? kept,
  };
}
