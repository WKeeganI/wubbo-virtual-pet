import { describe, expect, it } from "vitest";
import { HOUR_MS } from "./clock.ts";
import { explainDecision } from "./describe.ts";
import { createPet } from "./pet.ts";
import { createRng } from "./rng.ts";
import { decide, rankOptions } from "./scoring.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import { pointAt, travel, type Point } from "./planet.ts";
import { createStarterWorld, HOME, STARTER_BIOMES } from "./starter-world.ts";
import { biomeOf, storminess, weatherAt, weatherFor, type Falling } from "./weather.ts";
import type { World } from "./world.ts";

const world = createStarterWorld();
const snowy = pointAt(100, 1.3, 0.5);
const forest = travel(HOME, 3.6, 70);
const desert = STARTER_BIOMES.desert;
const TWO_WEEKS = 14 * 24;

/** What falls at a spot, hour by hour, for `hours` hours. */
function fallingAt(at: Point, hours = TWO_WEEKS, inWorld: World = world): Falling[] {
  return Array.from({ length: hours }, (_, h) => weatherAt(inWorld, at, h * HOUR_MS).falling);
}

describe("the weather", () => {
  it("is fair everywhere on the first day, a gentle start for a newborn", () => {
    for (const at of [HOME, forest, snowy]) {
      expect(fallingAt(at, 24).every((f) => f === "none")).toBe(true);
    }
  });

  it("rains in town and in the forest, and never snows there", () => {
    for (const at of [HOME, forest]) {
      const falls = fallingAt(at);
      expect(falls).toContain("rain");
      expect(falls).not.toContain("snow");
    }
  });

  it("snows in the snow, and never rains there", () => {
    const falls = fallingAt(snowy);
    expect(falls).toContain("snow");
    expect(falls).not.toContain("rain");
  });

  it("never rains or snows in the desert", () => {
    expect(fallingAt(desert).every((f) => f === "none")).toBe(true);
  });

  it("snows more often in the snow than it rains in town", () => {
    const share = (falls: Falling[]) => falls.filter((f) => f !== "none").length / falls.length;
    expect(share(fallingAt(snowy))).toBeGreaterThan(share(fallingAt(HOME)));
    expect(share(fallingAt(HOME))).toBeGreaterThan(0.05);
    expect(share(fallingAt(HOME))).toBeLessThan(0.4);
  });

  it("changes gently: a minute later, the sky's nearly the same", () => {
    for (let h = 30; h < 80; h += 0.37) {
      const now = storminess(HOME, h * HOUR_MS);
      const later = storminess(HOME, h * HOUR_MS + 60_000);
      expect(Math.abs(later - now)).toBeLessThan(0.01);
    }
  });

  it("sweeps round the planet: at one moment, it can be raining in one place and clear in another", () => {
    let mixed = false;
    for (let h = 30; h < TWO_WEEKS && !mixed; h++) {
      const round = [0, 1, 2, 3, 4, 5].map((k) => pointAt(100, 0.2, k));
      const falls = round.map((at) => weatherAt(world, at, h * HOUR_MS).falling);
      mixed = falls.includes("rain") && falls.includes("none");
    }
    expect(mixed).toBe(true);
  });

  it("is nearly the same a few steps away, even at the poles", () => {
    // 5 m along the sweep is at most 0.3 h of weather, and storminess changes at most
    // 0.375 an hour (the steepest part of a full swing): a gentle change, never a jump.
    const pole = { x: 0, y: 100, z: 0 };
    for (const at of [HOME, snowy, pole]) {
      for (let h = 30; h < 200; h += 1.7) {
        for (let k = 0; k < 8; k++) {
          const near = travel(at, (k * Math.PI) / 4, 5);
          expect(
            Math.abs(storminess(near, h * HOUR_MS) - storminess(at, h * HOUR_MS)),
          ).toBeLessThan(0.12);
        }
      }
    }
  });

  it("is the same every time for the same place and moment", () => {
    expect(fallingAt(HOME)).toEqual(fallingAt(HOME));
  });

  it("is mild, like a forest, in a world that doesn't know its biomes", () => {
    const plain: World = { ...world, biomes: undefined };
    const falls = fallingAt(HOME, TWO_WEEKS, plain);
    expect(falls).toContain("rain");
    expect(falls).not.toContain("snow");
  });

  it("gets cloudier before it rains, and the heavier the storm, the harder it falls", () => {
    expect(weatherFor("forest", 0.1).clouds).toBe(0);
    expect(weatherFor("forest", 0.5).clouds).toBeGreaterThan(0.3);
    expect(weatherFor("forest", 0.5).falling).toBe("none");
    expect(weatherFor("forest", 0.95).intensity).toBeGreaterThan(
      weatherFor("forest", 0.7).intensity,
    );
  });
});

describe("what the weather makes the pet do", () => {
  /** The first hour from `from` when it's (or isn't) raining at home, and at night if asked. */
  function firstHour(raining: boolean, night = false, from = 30): number {
    for (let h = from; h < 24 * 60; h++) {
      const hour = h % 24;
      // Night: its bedtime, after midnight.
      if (night && !(hour >= 1 && hour <= 3)) continue;
      const falls = weatherAt(world, HOME, h * HOUR_MS).falling === "rain";
      if (falls === raining) return h * HOUR_MS;
    }
    throw new Error("no such hour in sixty days");
  }
  const rainy = firstHour(true);
  const fair = firstHour(false);
  const content = { hunger: 80, energy: 80, fun: 70, social: 70, hygiene: 80 };
  const pet = createPet({ name: "Testy", needs: content, position: HOME });
  const noJitter = { ...DEFAULT_TUNING, jitter: 0 };
  const scoreOf = (id: string, nowMs: number, who = pet) =>
    rankOptions(who, world, noJitter, createRng(1), nowMs).find(
      (o) => o.commitment.action.id === id,
    );

  it("would rather not potter about out in the open while it's raining", () => {
    const wet = scoreOf("wander", rainy);
    const dry = scoreOf("wander", fair);
    expect(wet?.breakdown.weather).toBeGreaterThan(0);
    expect(dry?.breakdown.weather).toBe(0);
  });

  it("is drawn to shelter while it's raining: a look round a cottage, a chat under a bird tree", () => {
    expect(scoreOf("explore", rainy)?.breakdown.weather).toBeLessThan(0);
    expect(scoreOf("chat", rainy)?.breakdown.weather).toBeLessThan(0);
  });

  it("splashes in puddles only while it's raining", () => {
    expect(scoreOf("puddles", rainy)).toBeDefined();
    expect(scoreOf("puddles", fair)).toBeUndefined();
    expect(scoreOf("puddles", rainy)?.breakdown.weather).toBe(0);
  });

  it("plays in the snow only while it's snowing, where it is", () => {
    const snowing = Array.from({ length: 24 * 30 }, (_, h) => h * HOUR_MS).find(
      (ms) => weatherAt(world, snowy, ms).falling === "snow",
    );
    if (snowing === undefined) throw new Error("no snow in a month");
    const inTheSnow = createPet({ name: "Testy", needs: content, position: snowy });
    expect(scoreOf("snow", snowing, inTheSnow)).toBeDefined();
    expect(scoreOf("snow", rainy)).toBeUndefined();
  });

  it("sleeps in a cottage on a wet night in town, and camps out on a fine one", () => {
    const tired = createPet({ name: "Testy", needs: { ...content, energy: 25 }, position: HOME });
    const wetNight = decide(tired, world, noJitter, createRng(1), firstHour(true, true));
    expect(wetNight.decision.label).toBe("sleeping in a cottage");
    const fineNight = decide(tired, world, noJitter, createRng(1), firstHour(false, true));
    expect(fineNight.decision.label).toBe("camping out for the night");
  });

  it("camps under its umbrella on a wet night when no cottage is close", () => {
    // Deep in the forest, well away from the cottages round home.
    const deepForest = travel(HOME, 3.6, 110);
    expect(biomeOf(world, deepForest)).toBe("forest");
    const tired = createPet({
      name: "Testy",
      needs: { ...content, energy: 25 },
      position: deepForest,
    });
    // An hour of its bedtime when it's raining out in the forest, a long way from town.
    const wetNight = Array.from({ length: 24 * 60 }, (_, h) => h * HOUR_MS).find((ms) => {
      const hour = (ms / HOUR_MS) % 24;
      return hour >= 1 && hour <= 3 && weatherAt(world, deepForest, ms).falling === "rain";
    });
    if (wetNight === undefined) throw new Error("no wet night in the forest in two months");
    const { decision, commitment } = decide(tired, world, noJitter, createRng(1), wetNight);
    expect(decision.label).toBe("camping out under its umbrella");
    expect(commitment.target).toEqual(deepForest);
  });

  it("doesn't open its umbrella right under a big tree: it's under cover there already", () => {
    const tree = world.objects.find((o) => o.sheltered === true && o.id.startsWith("birds"));
    if (!tree) throw new Error("no bird tree");
    const underTree = createPet({ name: "Testy", needs: content, position: tree.position });
    expect(scoreOf("umbrella", rainy, underTree)).toBeUndefined();
  });

  it("only spawns its umbrella while it's raining where it is", () => {
    expect(scoreOf("umbrella", rainy)).toBeDefined();
    expect(scoreOf("umbrella", fair)).toBeUndefined();
    expect(scoreOf("umbrella-sleep", fair)).toBeUndefined();
  });

  it("says when it's raining, in why it chose what it did", () => {
    const { decision } = decide(pet, world, noJitter, createRng(1), rainy);
    expect(explainDecision(decision)).toContain("it's raining");
  });
});
