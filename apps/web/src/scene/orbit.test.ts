import { describe, expect, it } from "vitest";
import {
  easeInOut,
  fogAt,
  ORBIT_DISTANCE,
  orbitDistance,
  orbitPosition,
  swoopPosition,
} from "./orbit.ts";

const R = 100;
const centre = { x: 0, y: -R, z: 0 };
const fromCentre = (p: { x: number; y: number; z: number }) =>
  Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z);

describe("the landing view", () => {
  it("circles the planet from far out, always above the spot you'll land on", () => {
    for (const angle of [0, 1, 2, 3, 4, 5, 6]) {
      const camera = orbitPosition(R, angle);
      expect(fromCentre(camera)).toBeCloseTo(R * ORBIT_DISTANCE);
      expect(camera.y).toBeGreaterThan(0); // above the landing spot at the origin
    }
  });

  it("stands far enough back for the whole planet to fit, on a wide screen or a tall phone", () => {
    for (const aspect of [16 / 9, 4 / 3, 0.8, 9 / 19.5]) {
      const distance = orbitDistance(45, aspect);
      const vertical = (45 * Math.PI) / 180;
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
      // The planet's angular size from there, against the narrower way of the view.
      const planet = 2 * Math.asin(1 / distance);
      expect(planet).toBeLessThan(Math.min(vertical, horizontal));
      expect(distance).toBeGreaterThanOrEqual(ORBIT_DISTANCE);
    }
    expect(orbitDistance(45, 9 / 19.5)).toBeGreaterThan(orbitDistance(45, 16 / 9));
  });

  it("eases the swoop: slow to start, slow to land, halfway at the middle", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0.1)).toBeLessThan(0.1);
    expect(easeInOut(0.9)).toBeGreaterThan(0.9);
  });

  it("never swoops through the planet on the way down to the eyes of someone standing on top", () => {
    const eyes = { x: 0, y: 1.4, z: 0 };
    for (const angle of [0, 2, 4]) {
      const start = orbitPosition(R, angle);
      for (let t = 0; t <= 1; t += 0.02) {
        expect(fromCentre(swoopPosition(start, eyes, t))).toBeGreaterThan(R);
      }
    }
  });

  it("lifts the fog as you climb, and brings it back to the walking fog on the ground", () => {
    expect(fogAt(0)).toEqual({ near: 30, far: 85 });
    expect(fogAt(R * 2).far).toBeGreaterThan(R * ORBIT_DISTANCE * 3);
    expect(fogAt(10).far).toBeLessThan(fogAt(60).far);
  });
});
