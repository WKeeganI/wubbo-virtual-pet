import { describe, expect, it } from "vitest";
import { consolidate, EMPTY_MEMORY, likeOf, type Moment } from "./memory.ts";
import { isWalkable } from "./paths.ts";
import type { PetState } from "./pet.ts";
import { createPet } from "./pet.ts";
import { distance, offset, randomPoint } from "./planet.ts";
import { createRng } from "./rng.ts";
import { decide, listOptions, rankOptions, shoreSpots } from "./scoring.ts";
import { createStarterWorld, HOME, PLANET_RADIUS, STARTER_BIOMES } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const world = createStarterWorld();
const NOON = 12 * 3_600_000;
const noJitter = { ...DEFAULT_TUNING, jitter: 0 };

/** Every option a pet at `at` has, by action id (the first of each). */
function optionsAt(at = HOME) {
  const pet = createPet({ name: "Testy", position: at });
  return rankOptions(pet, world, noJitter, createRng(1), NOON);
}
const option = (id: string, at = HOME) => {
  const found = optionsAt(at).find((o) => o.commitment.action.id === id);
  if (!found) throw new Error(`no ${id} option`);
  return found;
};

describe("sleeping and napping wherever the pet is", () => {
  it("camps out for the night right where it is: no walk to a bed", () => {
    const somewhere = offset(HOME, 6, -3);
    const camp = option("sleep", somewhere);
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
  const [lake] = world.waters;

  it("has spots all round the lake's edge where the pet can stand", () => {
    const spots = shoreSpots(world);
    expect(spots.length).toBeGreaterThan(10);
    if (!lake) throw new Error("no lake");
    for (const spot of spots) {
      expect(isWalkable(world, spot)).toBe(true);
      expect(distance(spot, lake.at) - lake.radius).toBeLessThan(2);
    }
  });

  it("goes fishing at the water's edge, and the trip there takes effort", () => {
    const fishing = option("fish");
    expect(fishing.commitment.objectId).toBeNull();
    expect(shoreSpots(world)).toContainEqual(fishing.commitment.target);
    expect(fishing.breakdown.effort).toBe(DEFAULT_TUNING.effort);
  });

  it("rows out from a boat moored at the shore facing town", () => {
    const boat = world.objects.find((o) => o.id === "boat");
    expect(boat?.actions.map((a) => a.id)).toEqual(["row"]);
    if (boat && lake) {
      expect(distance(boat.position, lake.at) - lake.radius).toBeLessThan(2);
      expect(distance(boat.position, HOME)).toBeLessThan(distance(lake.at, HOME));
    }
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

  it("far from anything, still weighs the nearest berries and springs, but not far-off fun", () => {
    const desert = spotIn("desert", 11);
    const pet = createPet({ name: "Testy", position: desert });
    const objects = new Set(
      listOptions(pet, world, createRng(1)).flatMap((o) => (o.objectId ? [o.objectId] : [])),
    );
    // Something to eat and somewhere to wash is always weighed, however far...
    const food = world.objects.filter(
      (o) => objects.has(o.id) && o.actions.some((a) => a.id === "eat"),
    );
    expect(food.length).toBeGreaterThan(0);
    // ...but the boat on the far-off lake isn't worth thinking about from out here.
    expect(objects.has("boat")).toBe(false);
  });
});
