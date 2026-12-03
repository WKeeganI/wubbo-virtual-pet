import type { BrainEvent } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../db/database.ts";
import { createNewPet } from "./new-pet.ts";
import { createPetStore } from "./pet-store.ts";

const NOW = new Date(2026, 11, 3, 14, 5).getTime();

function freshStore() {
  return createPetStore(openDatabase(":memory:"));
}

describe("pet store", () => {
  it("has no pet until one is created", () => {
    expect(freshStore().loadFirst()).toBeNull();
  });

  it("a created pet loads back exactly as it was", () => {
    const store = freshStore();
    const created = store.create(
      createNewPet({ name: "Pebble", personality: { lazy: 1 }, seed: 42, nowMs: NOW }),
      NOW,
    );
    expect(store.loadFirst()).toEqual(created);
    expect(created.state.name).toBe("Pebble");
    expect(created.state.personality.lazy).toBe(1);
  });

  it("saves the state, the RNG position and new events together", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 42, nowMs: NOW }),
      NOW,
    );
    const changed = {
      ...pet,
      rngState: 123_456,
      simNowMs: pet.simNowMs + 60_000,
      state: { ...pet.state, needs: { ...pet.state.needs, hunger: 12.5 } },
    };
    const event: BrainEvent = {
      type: "needLow",
      atMs: changed.simNowMs,
      need: "hunger",
      value: 19,
    };
    store.save(changed, [event], NOW + 60_000);

    expect(store.loadFirst()).toEqual(changed);
    expect(store.recentEvents(pet.id, 10)).toEqual([event]);
  });

  it("returns the latest events, oldest first", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    const events: BrainEvent[] = [1, 2, 3, 4].map((n) => ({
      type: "interacted",
      atMs: n * 1000,
      kind: "pet",
      label: "got a pat",
    }));
    store.save(pet, events, NOW);
    expect(store.recentEvents(pet.id, 2).map((e) => e.atMs)).toEqual([3000, 4000]);
  });

  it("refuses to load saved state that the brain no longer understands", () => {
    const db = openDatabase(":memory:");
    const store = createPetStore(db);
    store.create(createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }), NOW);
    db.$client.exec(`UPDATE pets SET state = '{"name":"Pebble"}'`);
    expect(() => store.loadFirst()).toThrow();
  });
});

describe("createNewPet", () => {
  it("starts the pet's clock at the real time of day", () => {
    const pet = createNewPet({ name: "Pebble", personality: {}, seed: 7, nowMs: NOW });
    expect(pet.simNowMs).toBe((14 * 60 + 5) * 60_000);
    expect(pet.rngState).toBe(7);
  });
});
