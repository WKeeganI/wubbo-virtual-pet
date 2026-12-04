import { createStarterWorld, HOME, offset, STARTER_WORLD_VERSION } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { createNewPet } from "./new-pet.ts";
import type { StoredPet } from "./pet-store.ts";
import { fromFlatSave, moveIntoCurrentWorld } from "./world-upgrade.ts";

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
            target: offset(HOME, -6, 4),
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
    expect(pet.state.position).toEqual(HOME);
    expect(pet.state.needs.hunger).toBe(33);
  });

  it("a pet already in the current world is left alone", () => {
    const current = storedPet();
    expect(moveIntoCurrentWorld(current)).toEqual({ pet: current, moved: false });
  });
});

describe("loading a save from the flat garden", () => {
  /** What a pet saved before the world was round looks like, as JSON. */
  const flatState = { name: "Wubbo", position: { x: 3, z: -2 }, activity: { kind: "moving" } };
  const flatWorld = { version: 3, halfSize: 24, objects: [], freeActions: [], obstacles: [] };

  it("turns it round: the round starter world, the pet at home and idle", () => {
    const { state, world } = fromFlatSave(flatState, flatWorld);
    expect(state).toMatchObject({ name: "Wubbo", position: HOME, activity: { kind: "idle" } });
    expect(world).toMatchObject({ radius: createStarterWorld().radius });
  });

  it("keeps the old version number, so the usual move into the current world still happens", () => {
    const { world } = fromFlatSave(flatState, flatWorld);
    expect(world).toMatchObject({ version: 3 });
  });

  it("leaves a round save alone", () => {
    const round = storedPet();
    expect(fromFlatSave(round.state, round.world)).toEqual({
      state: round.state,
      world: round.world,
    });
  });
});
