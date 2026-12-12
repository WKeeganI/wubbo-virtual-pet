import { describe, expect, it } from "vitest";
import { describeEvent } from "./describe.ts";
import { curiosityFor, noticeNew, satisfied } from "./discovery.ts";
import { createPet, type PetState } from "./pet.ts";
import { createRng } from "./rng.ts";
import { decide, listOptions } from "./scoring.ts";
import { createStarterWorld, HOME, STARTER_WORLD_VERSION } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const world = createStarterWorld();
const NOW = 50 * 3_600_000;
const HOUR_MS = 3_600_000;

/** A pet that last knew world 14, before the castle. */
function fromWorld14(): PetState {
  return { ...createPet({ name: "Pebble" }), discoveries: { seenWorld: 14, curious: [] } };
}

describe("noticing what's new after an update", () => {
  it("a newborn takes its world as it finds it: nothing is new to it", () => {
    const { state, events } = noticeNew(createPet({ name: "Pebble" }), world, NOW, DEFAULT_TUNING);
    expect(events).toEqual([]);
    expect(state.discoveries).toEqual({ seenWorld: STARTER_WORLD_VERSION, curious: [] });
  });

  it("a pet from an older world spots what the update added, and says so", () => {
    const { state, events } = noticeNew(fromWorld14(), world, NOW, DEFAULT_TUNING);
    expect(events).toEqual([{ type: "noticed", atMs: NOW, things: ["the castle"] }]);
    expect(state.discoveries.curious).toEqual([
      {
        id: "castle",
        label: "the castle",
        untilMs: NOW + DEFAULT_TUNING.curiosity.hours * HOUR_MS,
      },
    ]);
    const [noticed] = events;
    if (!noticed) throw new Error("nothing noticed");
    expect(describeEvent(noticed, "Pebble")).toBe("Pebble spotted something new: the castle!");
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
