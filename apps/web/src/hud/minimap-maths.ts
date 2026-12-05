import { localOffset, offset, type Point } from "@wubbo/brain";

/*
 * The corner map's arithmetic, kept apart from the drawing so it can be tested. The map is
 * round and centred on you, turned so the way you face is up (like a satnav), and shows the
 * ground within `range` metres.
 *
 * Map coordinates run from -1 to 1 across the circle: x to the right, y up (ahead of you).
 */

export interface MapSpot {
  /** -1 (left edge) to 1 (right edge). */
  readonly x: number;
  /** -1 (bottom, behind you) to 1 (top, ahead of you). */
  readonly y: number;
}

/** Where `p` goes on the map, for someone standing at `me` facing `facing` (a compass bearing). */
export function toMap(me: Point, facing: number, p: Point, range: number): MapSpot {
  const { east, north } = localOffset(me, p);
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  // Turn the map so `facing` points up: "ahead" is along the facing, "right" a quarter turn on.
  const ahead = east * sin + north * cos;
  const right = east * cos - north * sin;
  return { x: right / range, y: ahead / range };
}

/**
 * The spot on the planet a place on the map shows: the reverse of `toMap`. (The turn that
 * takes east and north to right and ahead is its own reverse.)
 */
export function fromMap(me: Point, facing: number, spot: MapSpot, range: number): Point {
  const right = spot.x * range;
  const ahead = spot.y * range;
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  return offset(me, ahead * sin + right * cos, ahead * cos - right * sin);
}

/** Whether a spot is on the map (inside its circle). */
export function onMap(spot: MapSpot): boolean {
  return Math.hypot(spot.x, spot.y) <= 1;
}

/**
 * A spot that may be off the map, pulled in to sit just inside the edge in the same direction
 * (for pointing at the pet when it's further away than the map shows), with the angle it's
 * in: radians clockwise from straight up.
 */
export function atEdge(spot: MapSpot, inset = 0.86): MapSpot & { readonly angle: number } {
  const length = Math.hypot(spot.x, spot.y);
  const angle = Math.atan2(spot.x, spot.y);
  if (length <= inset) return { ...spot, angle };
  return { x: (spot.x / length) * inset, y: (spot.y / length) * inset, angle };
}
