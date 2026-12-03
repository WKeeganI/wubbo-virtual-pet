import { describe, expect, it } from "vitest";
import { ORBIT_SPEED, PAN_SPEED, orbitByKeys, panTarget } from "./birdseye.ts";

const limits = { minRadius: 5, maxRadius: 32 };

describe("sliding the bird's-eye view with WASD", () => {
  // The camera is south of the spot (larger z), so "into the screen" is north (-z).
  const camera = { x: 0, z: 10 };
  const spot = { x: 0, z: 0 };

  it("W slides into the screen", () => {
    const moved = panTarget(spot, camera, 1, 0, PAN_SPEED, 1, 100);
    expect(moved.z).toBeLessThan(0);
    expect(moved.x).toBeCloseTo(0);
  });

  it("D slides to the right of the screen", () => {
    const moved = panTarget(spot, camera, 0, 1, PAN_SPEED, 1, 100);
    expect(moved.x).toBeGreaterThan(0);
    expect(moved.z).toBeCloseTo(0);
  });

  it("isn't faster diagonally", () => {
    const moved = panTarget(spot, camera, 1, 1, PAN_SPEED, 0.1, 100);
    expect(Math.hypot(moved.x, moved.z)).toBeCloseTo(PAN_SPEED * 0.1);
  });

  it("stays over the island", () => {
    const moved = panTarget({ x: 9.9, z: 0 }, { x: 0, z: 0 }, 1, 0, PAN_SPEED, 0.1, 10);
    expect(Math.hypot(moved.x, moved.z)).toBeCloseTo(10);
  });
});

describe("the arrow keys in bird's-eye view", () => {
  const orbit = { radius: 16, around: 0 };

  it("left and right swing around at a steady speed", () => {
    expect(orbitByKeys(orbit, 1, 0, 0.1, limits).around).toBeCloseTo(ORBIT_SPEED.around * 0.1);
  });

  it("up raises the camera higher and down brings it lower", () => {
    expect(orbitByKeys(orbit, 0, 1, 0.1, limits).radius).toBeGreaterThan(16);
    expect(orbitByKeys(orbit, 0, -1, 0.1, limits).radius).toBeLessThan(16);
  });

  it("stays within the zoom limits", () => {
    expect(orbitByKeys({ ...orbit, radius: 32 }, 0, 1, 0.1, limits).radius).toBe(32);
    expect(orbitByKeys({ ...orbit, radius: 5 }, 0, -1, 0.1, limits).radius).toBe(5);
  });
});
