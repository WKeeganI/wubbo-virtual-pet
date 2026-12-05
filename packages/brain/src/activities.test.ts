import { describe, expect, it } from "vitest";
import { consolidate, EMPTY_MEMORY, likeOf, type Moment } from "./memory.ts";
import { isWalkable } from "./paths.ts";
import { createPet } from "./pet.ts";
import { distance, offset } from "./planet.ts";
import { createRng } from "./rng.ts";
import { listOptions, rankOptions, shoreSpots } from "./scoring.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";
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

  it("has nowhere it must go to sleep: the house is just somewhere to look round", () => {
    const house = world.objects.find((o) => o.id === "house");
    expect(house?.actions.map((a) => a.id)).toEqual(["explore"]);
  });

  it("has no shed any more", () => {
    expect(world.objects.some((o) => o.id === "shed")).toBe(false);
    expect(world.obstacles.some((o) => o.kind === "shed")).toBe(false);
  });
});

describe("going into any building", () => {
  const cottages = world.obstacles.filter((o) => o.kind.startsWith("cottage-"));

  it("gives every cottage a door with something to do inside, named like the cottage", () => {
    expect(cottages.length).toBeGreaterThanOrEqual(6);
    for (const cottage of cottages) {
      const door = world.objects.find((o) => o.id === cottage.kind);
      expect(door?.actions.map((a) => a.id)).toEqual(["explore"]);
      if (door) {
        expect(isWalkable(world, door.position)).toBe(true);
        expect(distance(door.position, cottage.at)).toBeLessThan(4);
      }
    }
  });

  it("only weighs the nearest couple of cottages: the same thing to do, wherever", () => {
    const pet = createPet({ name: "Testy", position: HOME });
    const doors = listOptions(pet, world, createRng(1)).filter((o) =>
      o.objectId?.startsWith("cottage-"),
    );
    expect(doors).toHaveLength(2);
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
