import { distance, HOME, offset } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { atEdge, fromMap, onMap, toMap } from "./minimap-maths.ts";

const NORTH = 0;
const EAST = Math.PI / 2;
/** A spot `east` and `north` metres from home. */
const at = (east: number, north: number) => offset(HOME, east, north);

describe("the corner map", () => {
  it("what's ahead of you is up, and behind you is down", () => {
    expect(toMap(HOME, NORTH, at(0, 20), 40).y).toBeCloseTo(0.5);
    expect(toMap(HOME, NORTH, at(0, -20), 40).y).toBeCloseTo(-0.5);
  });

  it("what's to your right is to the right", () => {
    const spot = toMap(HOME, NORTH, at(10, 0), 40);
    expect(spot.x).toBeCloseTo(0.25);
    expect(spot.y).toBeCloseTo(0);
  });

  it("turns with you: facing east, something east of you is straight ahead", () => {
    const spot = toMap(HOME, EAST, at(20, 0), 40);
    expect(spot.x).toBeCloseTo(0);
    expect(spot.y).toBeCloseTo(0.5);
    // ...and north is now on your left.
    expect(toMap(HOME, EAST, at(0, 20), 40).x).toBeCloseTo(-0.5);
  });

  it("shows only what's within range", () => {
    expect(onMap(toMap(HOME, NORTH, at(0, 30), 40))).toBe(true);
    expect(onMap(toMap(HOME, NORTH, at(0, 50), 40))).toBe(false);
  });

  it("the pet, out of range, sits on the edge, pointing its way", () => {
    // Far off to the right and a little ahead.
    const far = toMap(HOME, NORTH, at(100, 20), 40);
    const edge = atEdge(far);
    expect(Math.hypot(edge.x, edge.y)).toBeCloseTo(0.86);
    expect(Math.atan2(edge.x, edge.y)).toBeCloseTo(Math.atan2(far.x, far.y));
    expect(edge.angle).toBeGreaterThan(Math.PI / 4); // mostly to the right
  });

  it("the pet, in range, stays where it is", () => {
    const near = toMap(HOME, NORTH, at(5, 5), 40);
    expect(atEdge(near)).toMatchObject(near);
  });

  it("finds the spot on the planet a place on the map shows, the reverse of placing it", () => {
    const me = HOME;
    for (const facing of [0, 1, 2.5, 4]) {
      const p = offset(HOME, 7, -12);
      const back = fromMap(me, facing, toMap(me, facing, p, 40), 40);
      expect(distance(back, p)).toBeLessThan(0.01);
    }
  });
});
