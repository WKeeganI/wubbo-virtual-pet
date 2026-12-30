import { createStarterWorld, HOME, offset, STARTER_WORLD_VERSION } from "@wubbo/brain";
import { worldSchema } from "@wubbo/shared";
import { describe, expect, it } from "vitest";
import { createNewPet } from "./new-pet.ts";
import type { StoredPet } from "./pet-store.ts";
import { carryLikesInto, fromFlatSave, moveIntoCurrentWorld } from "./world-upgrade.ts";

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

  it("moves a pet standing on a new lamp post safely home on the first upgrade", () => {
    const old = storedPet();
    const lamp = old.world.obstacles.find((o) => o.kind === "streetlamp");
    if (!lamp) throw new Error("Missing streetlamp");
    const world = worldSchema.parse({
      ...old.world,
      version: 21,
      streets: undefined,
      obstacles: old.world.obstacles.filter((o) => o.kind !== "streetlamp"),
    });
    const { pet, moved } = moveIntoCurrentWorld({
      ...old,
      world,
      state: { ...old.state, position: lamp.at },
    });
    expect(moved).toBe(true);
    expect(pet.state.position).toEqual(HOME);
    expect(pet.world.streets).toEqual(old.world.streets);
    expect(moveIntoCurrentWorld(pet).moved).toBe(false);
  });

  it("an update in the night doesn't wake a sleeping pet or move it", () => {
    const old = storedPet();
    const spot = offset(HOME, 8, -6);
    const camp = createStarterWorld().freeActions.find((a) => a.id === "sleep");
    if (!camp) throw new Error("no camping out");
    const action = {
      id: camp.id,
      label: camp.label,
      durationSeconds: camp.durationSeconds,
      effects: camp.effects,
      tags: camp.tags,
    };
    const asleep: StoredPet = {
      ...old,
      world: { ...old.world, version: 1 },
      state: {
        ...old.state,
        position: spot,
        activity: {
          kind: "performing",
          commitment: { action, objectId: null, target: spot, path: [] },
          remainingSeconds: 3 * 3600,
        },
      },
    };
    const { pet, moved } = moveIntoCurrentWorld(asleep);
    expect(moved).toBe(true);
    expect(pet.state.position).toEqual(spot);
    expect(pet.state.activity).toEqual(asleep.state.activity);
  });

  it("a pet already in the current world is left alone", () => {
    const current = storedPet();
    expect(moveIntoCurrentWorld(current)).toEqual({ pet: current, moved: false });
  });

  it("a pet whose world was saved and loaded again is left alone (a restart is not a new world)", () => {
    // Loading puts each object's fields in the schema's order, not the order they were made
    // in: the same layout either way.
    const current = storedPet();
    const reloaded = {
      ...current,
      world: worldSchema.parse(JSON.parse(JSON.stringify(current.world))),
    };
    expect(moveIntoCurrentWorld(reloaded).moved).toBe(false);
  });

  it("a ball thrown somewhere else doesn't count as a different world", () => {
    const current = storedPet();
    const thrown = {
      ...current.world,
      objects: current.world.objects.map((o) =>
        o.id === "ball" ? { ...o, position: offset(o.position, 3, 2) } : o,
      ),
    };
    expect(moveIntoCurrentWorld({ ...current, world: thrown }).moved).toBe(false);
  });

  it("a world saved with the current version but an older layout is replaced", () => {
    // What a server restarting halfway through an edit saves: the new version number, the
    // old things in it (here, no cottages to go into).
    const current = storedPet();
    const halfway = {
      ...current.world,
      objects: current.world.objects.filter((o) => !o.id.startsWith("cottage-")),
    };
    const { pet, moved } = moveIntoCurrentWorld({ ...current, world: halfway });
    expect(moved).toBe(true);
    expect(pet.world).toEqual(createStarterWorld());
  });
});

describe("carrying likes into a new world", () => {
  const world = createStarterWorld();
  const memory = {
    shortTerm: [],
    longTerm: [],
    likes: [
      { key: "ball.play", label: "playing with the ball", like: 0.6 },
      { key: "shed.potter", label: "pottering about in the shed", like: 0.5 },
      { key: "house.nap", label: "napping in the house", like: 0.3 },
      { key: "nap", label: "curled up for a nap", like: 0.1 },
    ],
  };

  it("keeps likes by activity, wherever they were done", () => {
    const { likes } = carryLikesInto(memory, world);
    expect(likes[0]).toEqual({ key: "play", label: "playing with the ball", like: 0.6 });
  });

  it("drops likes for things the world no longer has, so no favourite is a shed", () => {
    const { likes } = carryLikesInto(memory, world);
    expect(likes.map((l) => l.key)).not.toContain("potter");
  });

  it("keeps the stronger of two likes that become one", () => {
    const { likes } = carryLikesInto(memory, world);
    expect(likes.filter((l) => l.key === "nap")).toEqual([
      { key: "nap", label: "napping in the house", like: 0.3 },
    ]);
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
