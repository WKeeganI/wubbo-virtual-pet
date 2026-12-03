import { createStarterWorld, type Obstacle } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { GRASS_HEIGHT, grassTufts } from "./grass-layout.ts";

describe("long grass", () => {
  const world = createStarterWorld();
  const tufts = grassTufts(world);

  it("grows the same way every time", () => {
    expect(grassTufts(world)).toEqual(tufts);
  });

  it("grows only in the meadows", () => {
    expect(tufts.length).toBeGreaterThan(500);
    for (const t of tufts) {
      const inMeadow = world.meadows.some((m) => Math.hypot(t.x - m.x, t.z - m.z) <= m.radius);
      expect(inMeadow).toBe(true);
    }
  });

  it("never grows out of a rock or a tree", () => {
    const rock: Obstacle = { shape: "circle", kind: "rock", x: 0, z: 0, radius: 1, height: 0.8 };
    const patch = { meadows: [{ x: 0, z: 0, radius: 3 }], obstacles: [rock] };
    const grown = grassTufts(patch);
    expect(grown.length).toBeGreaterThan(0);
    for (const t of grown) expect(Math.hypot(t.x, t.z)).toBeGreaterThan(1);
  });

  it("is tall in the thick of a patch and shorter at the edge, so it fades into the lawn", () => {
    const patch = { meadows: [{ x: 0, z: 0, radius: 4 }], obstacles: [] };
    const grown = grassTufts(patch);
    const middle = grown.filter((t) => Math.hypot(t.x, t.z) < 2);
    const rim = grown.filter((t) => Math.hypot(t.x, t.z) > 3.6);
    const average = (list: typeof grown) => list.reduce((s, t) => s + t.height, 0) / list.length;
    expect(average(middle)).toBeGreaterThan(GRASS_HEIGHT * 0.8);
    expect(average(rim)).toBeLessThan(average(middle) * 0.8);
  });

  it("with no meadows there's no grass", () => {
    expect(grassTufts({ meadows: [], obstacles: [] })).toEqual([]);
  });
});
