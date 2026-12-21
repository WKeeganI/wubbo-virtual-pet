import { describe, expect, it } from "vitest";
import { describeEvent } from "./describe.ts";
import { curiosityFor, noticeNew, satisfied } from "./discovery.ts";
import { createPet, type PetState } from "./pet.ts";
import { createRng } from "./rng.ts";
import { decide, listOptions, shoreSpots } from "./scoring.ts";
import { canDo } from "./hear.ts";
import { meetingPoint } from "./roaming.ts";
import { isWalkable } from "./paths.ts";
import { distance, randomPoint, type Point } from "./planet.ts";
import {
  createStarterWorld,
  HOME,
  PLANET_RADIUS,
  STARTER_BIOMES,
  STARTER_WORLD_VERSION,
} from "./starter-world.ts";
import { WORDS } from "./words.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const world = createStarterWorld();
const NOW = 50 * 3_600_000;
const HOUR_MS = 3_600_000;

/** A pet that last knew world `seenWorld`: 14 was before the castle, 15 before sandcastles. */
function fromWorld(seenWorld: number, position = HOME): PetState {
  return { ...createPet({ name: "Pebble", position }), discoveries: { seenWorld, curious: [] } };
}
const fromWorld14 = () => fromWorld(14);

describe("noticing what's new after an update", () => {
  it("a newborn takes its world as it finds it: nothing is new to it", () => {
    const { state, events } = noticeNew(createPet({ name: "Pebble" }), world, NOW, DEFAULT_TUNING);
    expect(events).toEqual([]);
    expect(state.discoveries).toEqual({ seenWorld: STARTER_WORLD_VERSION, curious: [] });
  });

  it("a pet from an older world spots what the update added, and says so", () => {
    const { state, events } = noticeNew(fromWorld(18), world, NOW, DEFAULT_TUNING);
    // (Then the railway, in world 20.)
    const animals = [
      "the cat",
      "the rabbits",
      "the deer",
      "the crabs",
      "the lizards",
      "the penguins",
      "the fox",
    ];
    const things = [...animals, "the railway station"];
    expect(events).toEqual([{ type: "noticed", atMs: NOW, things }]);
    // Curious about every kind: the nearest group of each.
    expect(state.discoveries.curious.map((c) => c.label)).toEqual(things);
    const rabbits = world.objects.filter((o) => o.name === "rabbits");
    const nearestRabbits = rabbits.reduce((a, b) =>
      distance(HOME, meetingPoint(a, NOW)) <= distance(HOME, meetingPoint(b, NOW)) ? a : b,
    );
    expect(state.discoveries.curious.find((c) => c.label === "the rabbits")?.id).toBe(
      nearestRabbits.id,
    );
    expect(state.discoveries.curious.every((c) => c.untilMs === NOW + 72 * HOUR_MS)).toBe(true);
    const [noticed] = events;
    if (!noticed) throw new Error("nothing noticed");
    expect(describeEvent(noticed, "Pebble")).toBe(
      "Pebble spotted something new: the cat, the rabbits, the deer, the crabs, the lizards, the penguins, the fox and the railway station!",
    );
  });

  it("a pet that missed several updates spots everything since the world it knew", () => {
    const { events } = noticeNew(fromWorld14(), world, NOW, DEFAULT_TUNING);
    const [noticed] = events;
    if (noticed?.type !== "noticed") throw new Error("nothing noticed");
    expect(noticed.things.slice(0, 2)).toEqual(["the castle", "the cat"]);
    expect(noticed.things).toContain("sand just right for sandcastles");
  });

  it("notices only once", () => {
    const once = noticeNew(fromWorld14(), world, NOW, DEFAULT_TUNING).state;
    expect(noticeNew(once, world, NOW + HOUR_MS, DEFAULT_TUNING).events).toEqual([]);
  });
});

describe("curiosity about something new", () => {
  const curious = () => noticeNew(fromWorld14(), world, NOW, DEFAULT_TUNING).state;
  const castleOption = (pet: PetState) =>
    listOptions(pet, world, createRng(1), NOW).find((o) => o.objectId === "castle");

  it("weighs going to see it from far away (it's well out of the usual reach from town)", () => {
    expect(castleOption({ ...createPet({ name: "Pebble" }), position: HOME })).toBeUndefined();
    expect(castleOption({ ...curious(), position: HOME })).toBeDefined();
  });

  it("pulls it towards the new thing, until it has tried it or a few days pass", () => {
    const pet = curious();
    const option = castleOption(pet);
    if (!option) throw new Error("no castle option");
    expect(curiosityFor(pet, option, NOW, DEFAULT_TUNING)).toBe(DEFAULT_TUNING.curiosity.pull);
    expect(curiosityFor(pet, option, NOW + 100 * HOUR_MS, DEFAULT_TUNING)).toBe(0);
    expect(curiosityFor(satisfied(pet, option), option, NOW, DEFAULT_TUNING)).toBe(0);
  });

  it("never goes to see it before eating when it's starving", () => {
    const starving = { ...curious(), needs: { ...curious().needs, hunger: 3 } };
    expect(decide(starving, world, DEFAULT_TUNING, createRng(1), NOW).decision.actionId).toBe(
      "eat",
    );
  });
});

describe("sandcastles, the second wish come true", () => {
  /** Somewhere in the desert, far from both lakes. */
  function farFromTheLakes(): Point {
    const rng = createRng(3);
    for (let i = 0; i < 20_000; i++) {
      const p = randomPoint(rng, PLANET_RADIUS);
      const fromLakes = Math.min(...world.waters.map((w) => distance(p, w.at) - w.radius));
      if (STARTER_BIOMES.at(p) === "desert" && fromLakes > 80 && isWalkable(world, p)) return p;
    }
    throw new Error("nowhere far from the lakes");
  }
  const sandcastleOption = (pet: PetState) =>
    listOptions(pet, world, createRng(1), NOW).find((o) => o.action.id === "sandcastle");

  it("builds them down at the water's edge, which is the beach", () => {
    const option = sandcastleOption(createPet({ name: "Pebble", position: HOME }));
    if (!option) throw new Error("no sandcastle option near home");
    expect(option.objectId).toBeNull();
    expect(shoreSpots(world)).toContainEqual(option.target);
    expect(STARTER_BIOMES.at(option.target)).toBe("beach");
  });

  it("goes all the way to a beach to try it once it's noticed, but not otherwise", () => {
    const far = farFromTheLakes();
    expect(sandcastleOption(fromWorld(16, far))).toBeUndefined();
    const curious = noticeNew(fromWorld(15, far), world, NOW, DEFAULT_TUNING).state;
    const option = sandcastleOption(curious);
    if (!option) throw new Error("no sandcastle option");
    expect(shoreSpots(world)).toContainEqual(option.target);
    expect(curiosityFor(curious, option, NOW, DEFAULT_TUNING)).toBe(DEFAULT_TUNING.curiosity.pull);
  });

  it("keeps only a plain action in its plans: what it said when it noticed it stays out", () => {
    const option = sandcastleOption(createPet({ name: "Pebble", position: HOME }));
    expect(option?.action).not.toHaveProperty("addedIn");
    expect(option?.action).not.toHaveProperty("name");
    expect(option?.action).not.toHaveProperty("where");
  });

  it("grants the wish for one: the word means this action", () => {
    const word = WORDS.find((w) => w.id === "build-a-sandcastle");
    if (!word) throw new Error("no word for building a sandcastle");
    expect(canDo(word, world)).toBe(true);
    expect(
      canDo(word, {
        ...world,
        freeActions: world.freeActions.filter((a) => a.id !== "sandcastle"),
      }),
    ).toBe(false);
  });
});
