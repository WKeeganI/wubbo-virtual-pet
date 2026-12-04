import { distance, HOME, offset } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { SNAP_DISTANCE, smoothPosition } from "./smoothing.ts";

/** A spot `east` metres east of home. */
const east = (metres: number) => offset(HOME, metres, 0);

describe("smoothPosition", () => {
  it("walks towards the server's position instead of hopping", () => {
    const shown = smoothPosition(HOME, east(1), 1, 0.1);
    expect(distance(HOME, shown)).toBeCloseTo(0.125);
    expect(distance(shown, east(1))).toBeCloseTo(0.875);
  });

  it("stops exactly on the target rather than overshooting", () => {
    expect(smoothPosition(HOME, east(0.05), 1, 0.1)).toEqual(east(0.05));
  });

  it("jumps straight there when it's far off", () => {
    const target = east(SNAP_DISTANCE + 1);
    expect(smoothPosition(HOME, target, 1, 0.016)).toEqual(target);
  });
});
