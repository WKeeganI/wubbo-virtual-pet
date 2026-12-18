import { describe, expect, it } from "vitest";
import { consolidate, EMPTY_MEMORY, likeOf, type Moment } from "./memory.ts";
import { isWalkable } from "./paths.ts";
import type { PetState } from "./pet.ts";
import { createPet, NO_TRAVELS, noteBiome } from "./pet.ts";
import { distance, offset, randomPoint, travel, type Point } from "./planet.ts";
import { createRng } from "./rng.ts";
import {
  decide,
  exploringTowards,
  listOptions,
  rankOptions,
  shoreSpots,
  wanderlustFor,
} from "./scoring.ts";
import { createBiomeMap, distanceToBiome } from "./biomes.ts";
import { createStarterWorld, HOME, PLANET_RADIUS, STARTER_BIOMES } from "./starter-world.ts";
import { tick } from "./tick.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const world = createStarterWorld();
const NOON = 12 * 3_600_000;
const noJitter = { ...DEFAULT_TUNING, jitter: 0 };

/** Its bedtime: after midnight, when a night's sleep is on offer. */
const ONE_AM = 1 * 3_600_000;

/** Every option a pet at `at` has, by action id (the first of each). */
function optionsAt(at = HOME, nowMs = NOON) {
  const pet = createPet({ name: "Testy", position: at });
  return rankOptions(pet, world, noJitter, createRng(1), nowMs);
}
const option = (id: string, at = HOME, nowMs = NOON) => {
  const found = optionsAt(at, nowMs).find((o) => o.commitment.action.id === id);
  if (!found) throw new Error(`no ${id} option`);
  return found;
};

describe("sleeping and napping wherever the pet is", () => {
  it("camps out for the night right where it is: no walk to a bed", () => {
    const somewhere = offset(HOME, 6, -3);
    const camp = option("sleep", somewhere, ONE_AM);
    expect(camp.commitment.objectId).toBeNull();
    expect(camp.commitment.target).toEqual(somewhere);
    expect(camp.commitment.action.label).toBe("camping out for the night");
  });

  it("naps on the spot too, but settling down takes a little effort, unlike sitting", () => {
    expect(option("nap").commitment.target).toEqual(HOME);
    expect(option("nap").breakdown.effort).toBe(DEFAULT_TUNING.effort);
    expect(option("sit").breakdown.effort).toBe(0);
  });

  it("has no home: the cottage that was Wubbo's house is just somewhere to look round", () => {
    expect(world.objects.some((o) => o.id === "house")).toBe(false);
    const first = world.objects.find((o) => o.id === "cottage-0");
    expect(first?.actions.map((a) => a.id)).toEqual(["explore", "sleep"]);
  });

  it("has no shed any more", () => {
    expect(world.objects.some((o) => o.id === "shed")).toBe(false);
    expect(world.obstacles.some((o) => o.kind === "shed")).toBe(false);
  });
});

describe("going into any building", () => {
  const cottages = world.obstacles.filter((o) => o.kind.startsWith("cottage-"));

  it("gives every cottage a door with a look round and a bed inside, named like the cottage", () => {
    expect(cottages.length).toBeGreaterThanOrEqual(6);
    for (const cottage of cottages) {
      const door = world.objects.find((o) => o.id === cottage.kind);
      expect(door?.actions.map((a) => a.id)).toEqual(["explore", "sleep"]);
      if (door) {
        expect(isWalkable(world, door.position)).toBe(true);
        expect(distance(door.position, cottage.at)).toBeLessThan(4);
      }
    }
  });

  it("only weighs the nearest couple of cottages: the same thing to do, wherever", () => {
    const pet = createPet({ name: "Testy", position: HOME });
    const doors = [
      ...new Set(
        listOptions(pet, world, createRng(1)).flatMap((o) =>
          o.objectId?.startsWith("cottage-") ? [o] : [],
        ),
      ),
    ];
    expect(new Set(doors.map((o) => o.objectId)).size).toBe(2);
    const nearest = world.objects
      .filter((o) => o.name === "cottage")
      .map((o) => distance(HOME, o.position))
      .sort((a, b) => a - b);
    for (const door of doors) {
      expect(distance(HOME, door.target)).toBeLessThanOrEqual((nearest[1] ?? 0) + 1e-9);
    }
  });
});

describe("fishing and the boat", () => {
  /** How far a spot is from the nearest lake's edge, metres. */
  const fromShore = (spot: Point) =>
    Math.min(...world.waters.map((w) => distance(spot, w.at) - w.radius));

  it("has spots all round both lakes' edges where the pet can stand", () => {
    const spots = shoreSpots(world);
    expect(spots.length).toBeGreaterThan(20);
    for (const spot of spots) {
      expect(isWalkable(world, spot)).toBe(true);
      expect(fromShore(spot)).toBeLessThan(2);
    }
    // Some by each lake.
    for (const water of world.waters) {
      expect(spots.some((s) => distance(s, water.at) - water.radius < 2)).toBe(true);
    }
  });

  it("goes fishing at the water's edge, and the trip there takes effort", () => {
    const fishing = option("fish");
    expect(fishing.commitment.objectId).toBeNull();
    expect(shoreSpots(world)).toContainEqual(fishing.commitment.target);
    expect(fishing.breakdown.effort).toBe(DEFAULT_TUNING.effort);
  });

  it("spawns its own boat at the nearest lake's shore to go rowing, a pastime like hiding", () => {
    expect(world.objects.some((o) => o.name === "rowing boat")).toBe(false);
    const rowing = option("row");
    expect(rowing.commitment.objectId).toBeNull();
    expect(shoreSpots(world)).toContainEqual(rowing.commitment.target);
    expect(rowing.breakdown.effort).toBe(0);
  });

  it("rows on the big lake too, when that's the one nearby", () => {
    const bigLake = world.waters[1];
    if (!bigLake) throw new Error("no big lake");
    const byTheBigLake = travel(bigLake.at, 0.5, bigLake.radius + 6);
    const target = option("row", byTheBigLake).commitment.target;
    expect(distance(target, bigLake.at) - bigLake.radius).toBeLessThan(2);
  });
});

describe("liking an activity wherever it's done", () => {
  const moment = (key: string, feeling: number): Moment => ({
    atMs: 0,
    kind: "activity",
    key,
    label: "having a look around a cottage",
    feeling,
  });

  it("builds one like from looking round different cottages", () => {
    const memory = {
      ...EMPTY_MEMORY,
      shortTerm: [moment("cottage-1.explore", 0.8), moment("cottage-2.explore", 0.8)],
    };
    const { memory: next } = consolidate(memory, DEFAULT_TUNING);
    expect(next.likes.map((like) => like.key)).toEqual(["explore"]);
    expect(likeOf(next, "cottage-7.explore")).toBeGreaterThan(0);
    expect(likeOf(next, "house.explore")).toBe(likeOf(next, "cottage-7.explore"));
  });
});

describe("roaming, with no home", () => {
  const { biomes } = { biomes: STARTER_BIOMES };
  /** A walkable spot well out in a biome. */
  function spotIn(biome: string, seed = 5) {
    const rng = createRng(seed);
    for (let i = 0; i < 20_000; i++) {
      const p = randomPoint(rng, PLANET_RADIUS);
      if (biomes.at(p) === biome && isWalkable(world, p)) return p;
    }
    throw new Error(`nowhere in the ${biome}`);
  }

  it("spawns its own bowl, ball and tub right where it is, anywhere on the planet", () => {
    const desert = spotIn("desert");
    for (const id of ["eat", "play", "bathe"]) {
      const spawned = optionsAt(desert).find(
        (o) => o.commitment.action.id === id && o.commitment.objectId === null,
      );
      expect(spawned?.commitment.target, id).toEqual(desert);
    }
  });

  it("would rather eat wild berries than from its bowl when a bush is right there", () => {
    const bush = world.objects.find((o) => o.name === "berry bush");
    if (!bush) throw new Error("no berry bushes");
    const hungry = createPet({ name: "Testy", position: bush.position, needs: { hunger: 20 } });
    const { decision } = decide(hungry, world, noJitter, createRng(1), NOON);
    expect(decision.actionId).toBe("eat");
    expect(decision.objectId).toBe(bush.id);
  });

  it("sets off to explore away from the places it's been lately", () => {
    const here = spotIn("forest", 9);
    // It's spent the morning a little to the north and east.
    const been = [offset(here, 6, 8), offset(here, 10, 2), offset(here, 3, 12)];
    const pet: PetState = {
      ...createPet({ name: "Testy", position: here }),
      recent: been.map((at, i) => ({ key: "sit", atMs: i * 600_000, seconds: 300, at })),
    };
    const journey = rankOptions(pet, world, noJitter, createRng(3), NOON).find(
      (o) => o.commitment.action.id === "journey",
    );
    if (!journey) throw new Error("no journey on offer");
    const target = journey.commitment.target;
    expect(distance(target, here)).toBeGreaterThan(20);
    // Further from where it's been than from where it is.
    for (const place of been) expect(distance(target, place)).toBeGreaterThan(20);
  });

  it("far from anything, still weighs the nearest company, but not a far-off meal, bed or boat", () => {
    const desert = spotIn("desert", 11);
    const pet = createPet({ name: "Testy", position: desert });
    const weighed = world.objects.filter((o) =>
      listOptions(pet, world, createRng(1)).some((option) => option.objectId === o.id),
    );
    // Company (the birds) is always weighed, however far: it can't make its own...
    expect(weighed.some((o) => o.actions.some((a) => a.id === "chat"))).toBe(true);
    // ...but it has its own bowl, tub and sleeping bag, so nothing for those is worth a trek,
    // and the boat on the far-off lake isn't worth thinking about from out here.
    const farOff = weighed.filter((o) => distance(o.position, desert) > 60);
    expect(farOff.every((o) => o.actions.some((a) => a.id === "chat"))).toBe(true);
    expect(weighed.some((o) => o.id === "boat")).toBe(false);
  });
});

describe("exploring the whole planet", () => {
  const HOUR = 3_600_000;
  const now = 100 * HOUR;
  const biomes = world.biomes;
  if (!biomes) throw new Error("the starter world should have biomes");
  const map = createBiomeMap(biomes);
  const desert = STARTER_BIOMES.desert;

  it("remembers when it arrived in a biome, and keeps that time while it stays", () => {
    const arrived = noteBiome(NO_TRAVELS, "desert", 5 * HOUR);
    const stayed = noteBiome(arrived, "desert", 7 * HOUR);
    expect(stayed).toMatchObject({ biome: "desert", arrivedMs: 5 * HOUR });
    expect(stayed.lastSeen.desert).toBe(7 * HOUR);
    const moved = noteBiome(stayed, "forest", 8 * HOUR);
    expect(moved).toMatchObject({ biome: "forest", arrivedMs: 8 * HOUR });
    expect(moved.lastSeen.desert).toBe(7 * HOUR);
  });

  it("sets off towards the biome it has missed longest", () => {
    // Been everywhere lately but the desert, on the far side of the planet.
    const lastSeen = { town: now, forest: now, beach: now, snow: now };
    const pet: PetState = {
      ...createPet({ name: "Testy" }),
      travels: { biome: "town", arrivedMs: now, lastSeen },
    };
    const before = distanceToBiome(map, biomes, "desert", HOME);
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(exploringTowards(pet, world, createRng(seed), now, DEFAULT_TUNING)).toBe("desert");
      const journey = listOptions(pet, world, createRng(seed), now).find(
        (o) => o.action.id === "journey",
      );
      if (!journey) throw new Error("no journey on offer");
      expect(distanceToBiome(map, biomes, "desert", journey.target)).toBeLessThan(before - 15);
    }
  });

  it("settles into a wild biome it's just reached for a while, then moves on", () => {
    const lastSeen = { town: now, forest: now, beach: now - 5 * HOUR, desert: now };
    const justArrived: PetState = {
      ...createPet({ name: "Testy", position: desert }),
      travels: { biome: "desert", arrivedMs: now - HOUR, lastSeen },
    };
    expect(exploringTowards(justArrived, world, createRng(1), now, DEFAULT_TUNING)).toBe("desert");
    const beenAWhile: PetState = {
      ...justArrived,
      travels: { ...justArrived.travels, arrivedMs: now - 4 * HOUR },
    };
    // The snow, never seen, beats the beach, seen five hours ago.
    expect(exploringTowards(beenAWhile, world, createRng(1), now, DEFAULT_TUNING)).toBe("snow");
  });

  it("doesn't settle in town: it's a small place it passes through", () => {
    const pet: PetState = {
      ...createPet({ name: "Testy" }),
      travels: { biome: "town", arrivedMs: now, lastSeen: { town: now } },
    };
    expect(exploringTowards(pet, world, createRng(1), now, DEFAULT_TUNING)).not.toBe("town");
  });

  it("has no wanderlust as a newborn: it grows the longer a biome goes unseen", () => {
    const newborn = createPet({ name: "Testy" });
    expect(wanderlustFor(newborn, world, now, DEFAULT_TUNING)).toBe(0);
    const inTown = (lastSeen: Partial<Record<string, number>>): PetState => ({
      ...newborn,
      travels: { biome: "town", arrivedMs: 0, lastSeen },
    });
    const all = (ms: number) => ({ town: now, forest: now, beach: now, snow: now, desert: ms });
    const halfADay = wanderlustFor(inTown(all(now - 12 * HOUR)), world, now, DEFAULT_TUNING);
    const twoDays = wanderlustFor(inTown(all(now - 48 * HOUR)), world, now, DEFAULT_TUNING);
    expect(halfADay).toBeCloseTo(DEFAULT_TUNING.wanderlust / 2);
    expect(twoDays).toBe(DEFAULT_TUNING.wanderlust);
    // Only setting off to explore feels it.
    const options = rankOptions(inTown(all(now - 48 * HOUR)), world, noJitter, createRng(1), now);
    const wanderlustOf = (id: string) =>
      options.find((o) => o.commitment.action.id === id)?.breakdown.wanderlust;
    expect(wanderlustOf("journey")).toBe(DEFAULT_TUNING.wanderlust);
    expect(wanderlustOf("sit")).toBe(0);
  });

  it("never longs to be off so much that it would go hungry", () => {
    const longingAndHungry: PetState = {
      ...createPet({ name: "Testy", needs: { hunger: 10 } }),
      travels: { biome: "town", arrivedMs: 0, lastSeen: { town: now, desert: now - 99 * HOUR } },
    };
    expect(decide(longingAndHungry, world, noJitter, createRng(1), now).decision.actionId).toBe(
      "eat",
    );
  });

  it("feels no wanderlust while settling into a wild biome it's just reached", () => {
    const lastSeen = { town: now - 50 * HOUR, desert: now };
    const settling: PetState = {
      ...createPet({ name: "Testy", position: desert }),
      travels: { biome: "desert", arrivedMs: now - HOUR, lastSeen },
    };
    expect(wanderlustFor(settling, world, now, DEFAULT_TUNING)).toBe(0);
    const settled: PetState = {
      ...settling,
      travels: { ...settling.travels, arrivedMs: now - 4 * HOUR },
    };
    expect(wanderlustFor(settled, world, now, DEFAULT_TUNING)).toBe(DEFAULT_TUNING.wanderlust);
  });

  it(
    "a playful pet, happy with hide and seek and a swim, still gets round the planet",
    { timeout: 60_000 },
    () => {
      // The example config's personality: before wanderlust it never left town and the lakes.
      let pet = createPet({ name: "Testy", personality: { playful: 0.5, lazy: -0.2 } });
      const rng = createRng(7);
      for (let s = 0; s < 6 * 8640; s++) {
        pet = tick(pet, { world, dtSeconds: 10, nowMs: 7 * HOUR + s * 10_000, rng }).state;
      }
      for (const biome of ["town", "forest", "beach", "desert", "snow"] as const) {
        expect(pet.travels.lastSeen[biome]).toBeDefined();
      }
    },
  );

  it("gets to every biome over a few days, not mostly round town", { timeout: 60_000 }, () => {
    let pet = createPet({ name: "Testy" });
    const rng = createRng(42);
    for (let s = 0; s < 5 * 8640; s++) {
      pet = tick(pet, { world, dtSeconds: 10, nowMs: 7 * HOUR + s * 10_000, rng }).state;
    }
    for (const biome of ["town", "forest", "beach", "desert", "snow"] as const) {
      expect(pet.travels.lastSeen[biome]).toBeDefined();
    }
  });
});
