import { createStarterWorld, STARTER_WORLD_VERSION } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { createNewPet } from "./new-pet.ts";
import type { StoredPet } from "./pet-store.ts";
import { moveIntoCurrentWorld } from "./world-upgrade.ts";

const NOW = new Date(2026, 11, 3, 14, 0).getTime();

function storedPet(): StoredPet {
  return { id: 1, ...createNewPet({ name: "Wubbo", personality: {}, seed: 1, nowMs: NOW }) };
}

describe("moving a saved pet into the current world", () => {
  it("a pet from an older layout gets the new garden and decides afresh, keeping its needs", () => {
    const old = storedPet();
    const oldWorld = { ...old.world, version: 1, obstacles: [] };
    const busy: StoredPet = {
      ...old,
      world: oldWorld,
      state: {
        ...old.state,
        needs: { ...old.state.needs, hunger: 33 },
        activity: {
          kind: "moving",
          commitment: {
            action: {
              id: "nap",
              label: "napping in the bed",
              durationSeconds: 60,
              effects: {},
              tags: [],
            },
            objectId: "bed",
            target: { x: -6, z: -4 },
            path: [],
          },
        },
      },
    };
    const { pet, moved } = moveIntoCurrentWorld(busy);
    expect(moved).toBe(true);
    expect(pet.world).toEqual(createStarterWorld());
    expect(pet.world.version).toBe(STARTER_WORLD_VERSION);
    expect(pet.state.activity).toEqual({ kind: "idle" });
    expect(pet.state.needs.hunger).toBe(33);
  });

  it("a pet already in the current world is left alone", () => {
    const current = storedPet();
    expect(moveIntoCurrentWorld(current)).toEqual({ pet: current, moved: false });
  });
});
