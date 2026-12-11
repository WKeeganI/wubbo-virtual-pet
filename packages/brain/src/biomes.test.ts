import { describe, expect, it } from "vitest";
import { BIOMES, createBiomeMap, wobble, type Biome } from "./biomes.ts";
import { isWalkable, travelDistance } from "./paths.ts";
import { bearing, distance, pointAt, randomPoint, travel, type Point } from "./planet.ts";
import { createRng } from "./rng.ts";
import { createStarterWorld, HOME, PLANET_RADIUS, STARTER_BIOMES } from "./starter-world.ts";

const world = createStarterWorld();
const biomes = STARTER_BIOMES;

/** How much of the planet each biome covers, from a fixed sample of spots. */
function shares(): Record<Biome, number> {
  const rng = createRng(1);
  const counts = Object.fromEntries(BIOMES.map((b) => [b, 0])) as Record<Biome, number>;
  const samples = 20_000;
  for (let i = 0; i < samples; i++) counts[biomes.at(randomPoint(rng, PLANET_RADIUS))]++;
  for (const b of BIOMES) counts[b] /= samples;
  return counts;
}

/** A spot the pet can stand on in a biome (fixed, so tests don't change run to run). */
function spotIn(biome: Biome): Point | undefined {
  const rng = createRng(7);
  for (let i = 0; i < 20_000; i++) {
    const p = randomPoint(rng, PLANET_RADIUS);
    if (biomes.at(p) === biome && isWalkable(world, p)) return p;
  }
  return undefined;
}

describe("the planet's biomes", () => {
  it("is laid out like a little Earth: snow at the poles, a desert on the far side", () => {
    expect(biomes.at(pointAt(PLANET_RADIUS, Math.PI / 2, 0))).toBe("snow");
    expect(biomes.at(pointAt(PLANET_RADIUS, -Math.PI / 2, 0))).toBe("snow");
    expect(biomes.at(biomes.desert)).toBe("desert");
    expect(distance(biomes.desert, HOME)).toBeGreaterThan(PLANET_RADIUS * 2.5);
  });

  it("starts the pet in town among the cottages", () => {
    expect(biomes.at(HOME)).toBe("town");
    for (const object of world.objects.filter((o) => o.name === "cottage")) {
      expect(biomes.at(object.position)).toBe("town");
    }
  });

  it("has a second, bigger lake out in the forest, with a beach of its own", () => {
    const [nearTown, big] = biomes.lakes;
    if (!nearTown || !big) throw new Error("two lakes");
    expect(big.radius).toBeGreaterThan(nearTown.radius * 1.4);
    expect(biomes.at(big.at)).toBe("lake");
    for (let angle = 0; angle < Math.PI * 2; angle += 0.5) {
      expect(biomes.at(travel(big.at, angle, big.radius + 1))).toBe("beach");
      expect(biomes.at(travel(big.at, angle, big.radius + 12))).toBe("forest");
    }
    expect(world.waters).toHaveLength(2);
    expect(isWalkable(world, big.at)).toBe(false);
  });

  it("scatters food, springs and bird trees over the planet, each in the biome it belongs to", () => {
    const wild = world.objects.filter((o) => /-(town|forest|beach|desert|snow)$/.test(o.id));
    expect(wild.length).toBeGreaterThan(50);
    for (const thing of wild) expect(thing.id.endsWith(`-${biomes.at(thing.position)}`)).toBe(true);
    const where = (name: string) =>
      new Set(wild.filter((o) => o.name === name).map((o) => biomes.at(o.position)));
    expect([...where("hot spring")]).toEqual(["snow"]);
    expect([...where("oasis")]).toEqual(["desert"]);
    expect([...where("cactus fruit")]).toEqual(["desert"]);
    // Wild food everywhere the pet might roam but the lake.
    const food = new Set([...where("berry bush"), ...where("cactus fruit")]);
    for (const biome of ["town", "forest", "beach", "desert", "snow"])
      expect(food).toContain(biome);
  });

  it("has a lake near town with a beach all round it", () => {
    expect(biomes.at(biomes.lake.at)).toBe("lake");
    expect(distance(biomes.lake.at, HOME)).toBeLessThan(PLANET_RADIUS);
    const rng = createRng(3);
    for (let i = 0; i < 24; i++) {
      // Just past the water, all the way round.
      const angle = (i / 24) * Math.PI * 2 + rng.next() * 0.1;
      const p = travel(biomes.lake.at, angle, biomes.lake.radius + 1);
      expect(biomes.at(p)).toBe("beach");
    }
  });

  it("gives every biome a fair share of the planet, mostly forest", () => {
    const share = shares();
    expect(share.forest).toBeGreaterThan(0.45);
    expect(share.desert).toBeGreaterThan(0.12);
    expect(share.snow).toBeGreaterThan(0.06);
    expect(share.town).toBeGreaterThan(0.015);
    expect(share.beach).toBeGreaterThan(0.002);
    expect(share.lake).toBeGreaterThan(0.002);
  });

  it("is the same every time for the same planet", () => {
    const again = createBiomeMap({ radius: PLANET_RADIUS, home: HOME, townRadius: 34 });
    const rng = createRng(9);
    for (let i = 0; i < 500; i++) {
      const p = randomPoint(rng, PLANET_RADIUS);
      expect(again.at(p)).toBe(biomes.at(p));
    }
  });

  it("wobbles its edges gently, never past about ±1", () => {
    const rng = createRng(11);
    for (let i = 0; i < 1000; i++) {
      const w = wobble(randomPoint(rng, PLANET_RADIUS));
      expect(Math.abs(w)).toBeLessThanOrEqual(1);
    }
  });
});

describe("what grows in each biome", () => {
  const where = (kind: string) =>
    new Set(world.obstacles.filter((o) => o.kind === kind).map((o) => biomes.at(o.at)));

  it("keeps palms to the beach, cacti to the desert and snowy pines to the snow", () => {
    expect([...where("palm")]).toEqual(["beach"]);
    expect([...where("cactus")]).toEqual(["desert"]);
    expect([...where("snowpine")]).toEqual(["snow"]);
  });

  it("puts cottages in town, facing home", () => {
    // The town's cottages round the green (the first, once Wubbo's house, faces south).
    const cottages = world.obstacles.filter(
      (o) => o.kind.startsWith("cottage-") && o.kind !== "cottage-0",
    );
    expect(cottages.length).toBeGreaterThanOrEqual(6);
    for (const cottage of cottages) {
      expect(biomes.at(cottage.at)).toBe("town");
      if (cottage.shape === "box") expect(cottage.facing).toBeCloseTo(bearing(cottage.at, HOME), 6);
    }
  });

  it("keeps the forest's trees out of the desert, the snow and the water", () => {
    for (const biome of where("tree")) expect(["forest", "town"]).toContain(biome);
  });

  it("grows enough of each to fill its biome", () => {
    const count = (kind: string) => world.obstacles.filter((o) => o.kind === kind).length;
    expect(count("tree")).toBeGreaterThan(1500);
    expect(count("cactus")).toBeGreaterThan(150);
    expect(count("snowpine")).toBeGreaterThan(150);
    expect(count("palm")).toBeGreaterThanOrEqual(10);
  });

  it("lets the pet walk from home to every biome but the lake", () => {
    for (const biome of BIOMES.filter((b) => b !== "lake")) {
      const spot = spotIn(biome);
      expect(spot, `a spot in the ${biome}`).toBeDefined();
      if (spot) expect(travelDistance(world, HOME, spot)).toBeLessThan(Infinity);
    }
  });

  it("keeps the pet out of the lake", () => {
    expect(isWalkable(world, biomes.lake.at)).toBe(false);
  });
});
