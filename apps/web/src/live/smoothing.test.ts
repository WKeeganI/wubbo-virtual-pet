import { describe, expect, it } from "vitest";
import { SNAP_DISTANCE, smoothPosition } from "./smoothing.ts";

describe("smoothPosition", () => {
  it("walks towards the server's position instead of hopping", () => {
    const shown = smoothPosition({ x: 0, z: 0 }, { x: 1, z: 0 }, 1, 0.1);
    expect(shown.x).toBeCloseTo(0.125);
    expect(shown.z).toBe(0);
  });

  it("stops exactly on the target rather than overshooting", () => {
    expect(smoothPosition({ x: 0, z: 0 }, { x: 0.05, z: 0 }, 1, 0.1)).toEqual({ x: 0.05, z: 0 });
  });

  it("jumps straight there when it's far off", () => {
    const target = { x: SNAP_DISTANCE + 1, z: 0 };
    expect(smoothPosition({ x: 0, z: 0 }, target, 1, 0.016)).toEqual(target);
  });
});
