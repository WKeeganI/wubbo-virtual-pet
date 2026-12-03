import { distance, type PetState, type Vec2 } from "@wubbo/brain";

/**
 * Where the pet stands to use each object: how far back from its centre (`standOff`) and how
 * high (`lift`: up on the bed, sunk into the pond). The brain walks the pet to an object's
 * centre; this only changes where the blob is drawn.
 */
export const USE_SPOTS: Readonly<Record<string, { standOff: number; lift: number }>> = {
  bowl: { standOff: 0.95, lift: 0 },
  // The pet goes in through the door (and out of sight): no stand-off.
  house: { standOff: 0, lift: 0 },
  shed: { standOff: 0, lift: 0 },
  ball: { standOff: 0.75, lift: 0 },
  pond: { standOff: 0, lift: -0.25 },
  tree: { standOff: 1.3, lift: 0 },
};
const DEFAULT_SPOT = { standOff: 0.8, lift: 0 };

export interface Placement {
  /** Where to draw the pet on the ground. */
  readonly position: Vec2;
  /** Height offset (e.g. lying on the bed). */
  readonly lift: number;
  /** Unit vector the pet faces. Pass it back next frame as `lastFacing`. */
  readonly facing: Vec2;
}

function normalise(v: Vec2): Vec2 | null {
  const length = Math.hypot(v.x, v.z);
  return length > 1e-6 ? { x: v.x / length, z: v.z / length } : null;
}

/** Works out where and which way to draw the pet. */
export function placePet(state: PetState, lastFacing: Vec2): Placement {
  const { activity } = state;
  // On the way somewhere, before the last leg of the route (or heading nowhere in particular):
  // draw it where it is, facing the next waypoint.
  const enRoute = activity.kind === "moving" && activity.commitment.path.length > 1;
  if (activity.kind === "idle" || activity.commitment.objectId === null || enRoute) {
    const next =
      activity.kind === "moving"
        ? (activity.commitment.path[0] ?? activity.commitment.target)
        : null;
    const travel = next
      ? normalise({ x: next.x - state.position.x, z: next.z - state.position.z })
      : null;
    return { position: state.position, lift: 0, facing: travel ?? lastFacing };
  }

  const { target, objectId } = activity.commitment;
  const spot = USE_SPOTS[objectId] ?? DEFAULT_SPOT;
  const toTarget = normalise({ x: target.x - state.position.x, z: target.z - state.position.z });
  const facing = toTarget ?? lastFacing;
  // Stop `standOff` metres short of the object; further away, draw the pet where it is.
  const back = Math.max(spot.standOff, distance(state.position, target));
  return {
    position: { x: target.x - facing.x * back, z: target.z - facing.z * back },
    lift: activity.kind === "performing" ? spot.lift : 0,
    facing,
  };
}
