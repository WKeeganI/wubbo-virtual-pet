import { describe, expect, it } from "vitest";
import { describeEvent } from "./describe.ts";
import { ballLanding, interact, moveObject } from "./interactions.ts";
import { createPet } from "./pet.ts";
import { isWalkable } from "./paths.ts";
import { distance, offset } from "./planet.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";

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
          action: { id: "nap", label: "napping", durationSeconds: 60, effects: {}, tags: [] },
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
