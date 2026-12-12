import { describe, expect, it } from "vitest";
import { describeEvent } from "./describe.ts";
import { asleep, ballLanding, interact, moveObject } from "./interactions.ts";
import { createPet, type PetState } from "./pet.ts";
import { isWalkable } from "./paths.ts";
import { distance, offset } from "./planet.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";

/** A pet doing `actionId` on the spot, for a while yet. */
function doing(actionId: string): PetState {
  const pet = createPet({ name: "Pebble" });
  const action = { id: actionId, label: actionId, durationSeconds: 3600, effects: {}, tags: [] };
  return {
    ...pet,
    activity: {
      kind: "performing",
      commitment: { action, objectId: null, target: pet.position, path: [] },
      remainingSeconds: 1800,
    },
  };
}

describe("visitors and a sleeping pet", () => {
  it("knows a nap from a night's sleep", () => {
    expect(asleep(doing("nap"))).toBe("nap");
    expect(asleep(doing("sleep"))).toBe("night");
    expect(asleep(doing("umbrella-sleep"))).toBe("night");
    expect(asleep(doing("play"))).toBeNull();
  });

  it("a pat or a snack wakes it from a nap, and it decides what to do next", () => {
    const { state, event } = interact(doing("nap"), "pet", 0);
    expect(state.activity).toEqual({ kind: "idle" });
    expect(event).toMatchObject({ label: "got a pat and woke up from its nap" });
  });

  it("doesn't wake it from anything else", () => {
    expect(interact(doing("play"), "feed", 0).state.activity.kind).toBe("performing");
  });
});

describe("visitor interactions", () => {
  it("feeding a hungry pet fills it up a bit", () => {
    const pet = createPet({ name: "Pebble", needs: { hunger: 30 } });
    expect(interact(pet, "feed", 0).state.needs.hunger).toBe(50);
  });

  it("a pat helps with loneliness and boredom", () => {
    const pet = createPet({ name: "Pebble", needs: { social: 40, fun: 40 } });
    const { needs } = interact(pet, "pet", 0).state;
    expect(needs.social).toBe(55);
    expect(needs.fun).toBe(45);
  });

  it("doesn't interrupt what the pet is doing", () => {
    const pet = createPet({ name: "Pebble" });
    const busy = {
      ...pet,
      activity: {
        kind: "performing" as const,
        commitment: {
          action: { id: "sit", label: "sitting", durationSeconds: 60, effects: {}, tags: [] },
          objectId: null,
          target: pet.position,
          path: [],
        },
        remainingSeconds: 30,
      },
    };
    expect(interact(busy, "pet", 0).state.activity).toBe(busy.activity);
  });

  it("reports what happened in the pet's own name", () => {
    const { event } = interact(createPet({ name: "Pebble" }), "feed", 1000);
    expect(event).toEqual({
      type: "interacted",
      atMs: 1000,
      kind: "feed",
      label: "was given a snack",
    });
    expect(describeEvent(event, "Pebble")).toBe("Pebble was given a snack");
  });

  it("moving an object gives a new world and leaves the original alone", () => {
    const world = createStarterWorld();
    const before = world.objects.find((o) => o.id === "cottage-0")?.position;
    const landing = offset(HOME, -9, 9);
    const moved = moveObject(world, "cottage-0", landing);
    expect(moved.objects.find((o) => o.id === "cottage-0")?.position).toEqual(landing);
    expect(world.objects.find((o) => o.id === "cottage-0")?.position).toEqual(before);
  });

  it("a thrown ball lands a few metres from the pet, on open ground", () => {
    const world = createStarterWorld();
    let n = 0.1;
    const random = () => (n = (n * 7.3 + 0.17) % 1);
    for (let i = 0; i < 20; i++) {
      const spot = ballLanding(world, HOME, random);
      expect(distance(HOME, spot)).toBeLessThanOrEqual(12.001);
      expect(isWalkable(world, spot)).toBe(true);
    }
  });
});
