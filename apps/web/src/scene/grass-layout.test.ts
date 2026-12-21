import { createStarterWorld, distance, HOME, railwayCovers, type Obstacle } from "@wubbo/brain";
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
      const inMeadow = world.meadows.some((m) => distance(t.at, m.at) <= m.radius + 1e-6);
      expect(inMeadow).toBe(true);
    }
  });

  it("never grows out of a rock or a tree", () => {
    const rock: Obstacle = { shape: "circle", kind: "rock", at: HOME, radius: 1, height: 0.8 };
    const patch = { meadows: [{ at: HOME, radius: 3 }], obstacles: [rock] };
    const grown = grassTufts(patch);
    expect(grown.length).toBeGreaterThan(0);
    for (const t of grown) expect(distance(t.at, HOME)).toBeGreaterThan(1);
  });

  it("is kept cut along the railway, blades and all", () => {
    const onRailway = railwayCovers(world);
    expect(tufts.filter((t) => onRailway(t.at, 0.45))).toEqual([]);
    // Some patches do cross the line: this isn't true by luck.
    const uncut = grassTufts({ meadows: world.meadows, obstacles: world.obstacles });
    expect(uncut.length).toBeGreaterThan(tufts.length);
  });

  it("is tall in the thick of a patch and shorter at the edge, so it fades into the lawn", () => {
    const patch = { meadows: [{ at: HOME, radius: 4 }], obstacles: [] };
    const grown = grassTufts(patch);
    const middle = grown.filter((t) => distance(t.at, HOME) < 2);
    const rim = grown.filter((t) => distance(t.at, HOME) > 3.6);
    const average = (list: typeof grown) => list.reduce((s, t) => s + t.height, 0) / list.length;
    expect(average(middle)).toBeGreaterThan(GRASS_HEIGHT * 0.8);
    expect(average(rim)).toBeLessThan(average(middle) * 0.8);
  });

  it("with no meadows there's no grass", () => {
    expect(grassTufts({ meadows: [], obstacles: [] })).toEqual([]);
  });
});
