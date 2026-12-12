import {
  createRng,
  createStarterWorld,
  distance,
  isWalkable,
  STARTER_BIOMES,
  travel,
} from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { isStartBiome, nearThing, START_BIOMES, startIn } from "./biome-start.ts";

describe("starting a local pet in a biome", () => {
  const world = createStarterWorld();

  it("finds a spot the pet can stand on, well inside every biome but the lake", () => {
    for (const biome of START_BIOMES) {
      const spot = startIn(world, STARTER_BIOMES, biome, createRng(1));
      expect(spot, biome).not.toBeNull();
      if (spot) {
        expect(STARTER_BIOMES.at(spot)).toBe(biome);
        expect(isWalkable(world, spot)).toBe(true);
        // All but the beach, a ring too narrow to be 8 m deep in.
        for (let k = 0; k < 4 && biome !== "beach"; k++) {
          expect(STARTER_BIOMES.at(travel(spot, (k * Math.PI) / 2, 8))).toBe(biome);
        }
      }
    }
  });

  it("only accepts the biomes it can start in from the URL", () => {
    expect(isStartBiome("desert")).toBe(true);
    expect(isStartBiome("lake")).toBe(false);
    expect(isStartBiome("moon")).toBe(false);
    expect(isStartBiome(null)).toBe(false);
  });
});

describe("starting beside a thing", () => {
  it("finds a spot a few metres from it where the pet can stand", () => {
    const world = createStarterWorld();
    const castle = world.objects.find((o) => o.id === "castle");
    const spot = nearThing(world, "castle");
    if (!castle || !spot) throw new Error("no castle");
    expect(distance(spot, castle.position)).toBeLessThan(6);
    expect(isWalkable(world, spot)).toBe(true);
    expect(nearThing(world, "a-unicorn-stable")).toBeNull();
    expect(nearThing(world, null)).toBeNull();
  });
});
