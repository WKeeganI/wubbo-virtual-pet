import { createPet, createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { buildWishBoard, grantUpdate } from "./wish-board.ts";

const world = createStarterWorld();
const pet = createPet({ name: "Wubbo" });

describe("the public wish board", () => {
  it("uses recency to break ties for the top ten and keeps grants even below that cutoff", () => {
    const wishes = [
      "town",
      "forest",
      "deep-forest",
      "beach",
      "lake",
      "big-lake",
      "desert",
      "snow",
      "north-pole",
      "south-pole",
      "sky",
    ].map((place, index) => ({
      shape: "there-should-be",
      words: ["a-treehouse", "place-the-" + place],
      count: 2,
      lastAskedAt: index,
      grantedAt: null,
    }));
    const grant = {
      shape: "should",
      words: ["build-a-sandcastle"],
      count: 1,
      lastAskedAt: 0,
      grantedAt: 1,
    };
    const idea = { ...grant, shape: "look-great", words: ["feature-whiskers"], grantedAt: null };
    const board = buildWishBoard([...wishes, grant, idea], pet, world);
    expect(board.looks.map((w) => w.about)).toEqual(["whiskers"]);
    expect(board.open).toHaveLength(10);
    expect(board.open[0]?.about).toBe("a treehouse in the sky");
    expect(board.open[9]?.about).toBe("a treehouse in the forest");
    expect(board.granted.map((g) => g.about)).toEqual(["build a sandcastle"]);
  });

  it("reports feature growth in the grant history without claiming it was an activity", () => {
    const row = {
      shape: "look-great",
      words: ["feature-sun-freckles"],
      count: 5,
      lastAskedAt: 1,
      grantedAt: 2,
    };
    const update = (stage: number) => {
      const [grant] = buildWishBoard(
        [row],
        { ...pet, looks: { ...pet.looks, features: [{ kind: "sun", stage }] } },
        world,
      ).granted;
      if (!grant) throw new Error("Missing feature grant");
      return grantUpdate(grant, pet.name);
    };
    expect(update(1)).toBe("Wubbo is growing sun freckles!");
    expect(update(4)).toBe("Wubbo has sun freckles now!");
    const [past] = buildWishBoard(
      [row],
      { ...pet, looks: { ...pet.looks, pastFeatures: ["sun"] } },
      world,
    ).granted;
    if (!past) throw new Error("Missing past grant");
    expect(grantUpdate(past, pet.name)).toBe("Wubbo once had sun freckles.");
  });

  it("combines earlier rides with today's and uses the pet's learned taste for trains", () => {
    const key = "ride-the-train";
    const label = "riding the train";
    const grant = {
      shape: "there-should-be",
      words: ["a-train-station", "place-the-town"],
      count: 1,
      lastAskedAt: 0,
      grantedAt: 1,
    };
    const state = {
      ...pet,
      memory: { ...pet.memory, likes: [{ key, label, like: 0.9 }] },
      lifetime: { metres: 100, activities: { [key]: { count: 10, label } } },
      today: {
        ...pet.today,
        activities: [
          {
            key: "station-forest." + key,
            label: "riding the train to the desert",
            tags: [],
            count: 1,
            seconds: 60,
          },
        ],
      },
    };
    const [ride] = buildWishBoard([grant], state, world).granted;
    if (!ride || !("times" in ride)) throw new Error("Missing railway grant");
    expect(ride.times).toBe(11);
    expect(grantUpdate(ride, pet.name)).toBe("Wubbo tried riding the train and loves it.");
  });
});
