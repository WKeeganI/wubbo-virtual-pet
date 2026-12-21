import { describe, expect, it } from "vitest";
import { openDatabase } from "../db/database.ts";
import { createLivePet } from "./live-pet.ts";
import { createNewPet } from "./new-pet.ts";
import { createPetStore, type StoredPet } from "./pet-store.ts";

const BORN = new Date(2026, 11, 3, 9, 0).getTime();
const HOUR_MS = 3_600_000;

function newStoredPet(overrides: Partial<StoredPet> = {}): StoredPet {
  return {
    id: 1,
    ...createNewPet({ name: "Pebble", personality: {}, seed: 42, nowMs: BORN }),
    ...overrides,
  };
}

describe("live pet", () => {
  it("keeps what visitors said for the mailbag, even after a restart", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    pet.hear({ shape: "compliment", words: ["compliment-cute"] }, true, 0);
    expect(pet.mailbag(5).map((l) => l.sentence)).toEqual(["You're cute!"]);
    // A restart refills it from the saved events.
    const { events } = pet.takeUnsaved();
    const restarted = createLivePet({ stored: newStoredPet(), recentEvents: events });
    expect(restarted.mailbag(5).map((l) => l.sentence)).toEqual(["You're cute!"]);
  });

  it("refills the mailbag from what visitors said, even when a busy day came after", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    pet.hear({ shape: "compliment", words: ["compliment-cute"] }, true, 0);
    const heard = pet.takeUnsaved().events.filter((e) => e.type === "heard");
    // The latest events of all kinds hold nothing said; what was said comes on its own.
    const restarted = createLivePet({
      stored: newStoredPet(),
      recentEvents: [],
      recentHeard: heard,
    });
    expect(restarted.mailbag(5).map((l) => l.sentence)).toEqual(["You're cute!"]);
  });

  it("turns visitors away while it's asleep for the night", () => {
    const base = newStoredPet();
    const camp = base.world.freeActions.find((a) => a.id === "sleep");
    if (!camp) throw new Error("no camping out");
    const action = {
      id: camp.id,
      label: camp.label,
      durationSeconds: camp.durationSeconds,
      effects: camp.effects,
      tags: camp.tags,
    };
    const sleeping = newStoredPet({
      state: {
        ...base.state,
        activity: {
          kind: "performing",
          commitment: { action, objectId: null, target: base.state.position, path: [] },
          remainingSeconds: 6 * 3600,
        },
      },
    });
    const pet = createLivePet({ stored: sleeping, recentEvents: [] });
    const result = pet.interact("feed");
    expect(result).toEqual({
      ok: false,
      error: "Pebble is asleep for the night. Come back in the morning!",
    });
    expect(pet.state.activity.kind).toBe("performing");
  });

  it("advances in whole steps up to the target time and keeps a log", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    const start = pet.simNowMs;
    const lines = pet.advanceTo(start + 2 * HOUR_MS + 500, 1);
    expect(pet.simNowMs).toBe(start + 2 * HOUR_MS);
    expect(lines.length).toBeGreaterThan(0);
    expect(pet.snapshot().log[0]).toEqual(lines.at(-1));
  });

  it("a pet saved and reloaded carries on exactly as if it had never stopped", () => {
    const store = createPetStore(openDatabase(":memory:"));
    const created = store.create(
      createNewPet({ name: "Pebble", personality: { playful: 1 }, seed: 99, nowMs: BORN }),
      BORN,
    );
    const start = created.simNowMs;

    // One pet runs for two hours without stopping.
    const uninterrupted = createLivePet({ stored: created, recentEvents: [] });
    uninterrupted.advanceTo(start + 2 * HOUR_MS, 1);

    // Another runs for one hour, is saved, "restarts" from the database and runs one more.
    const first = createLivePet({ stored: created, recentEvents: [] });
    first.advanceTo(start + HOUR_MS, 1);
    const { pet, events } = first.takeUnsaved();
    store.save(pet, events, BORN + HOUR_MS);

    const reloaded = store.loadFirst();
    if (!reloaded) throw new Error("the pet wasn't saved");
    const second = createLivePet({
      stored: reloaded,
      recentEvents: store.recentEvents(reloaded.id, 200),
    });
    second.advanceTo(start + 2 * HOUR_MS, 1);

    expect(second.snapshot().pet).toEqual(uninterrupted.snapshot().pet);
    expect(second.simNowMs).toBe(uninterrupted.simNowMs);
    // The log survives the restart too.
    expect(second.log(5)).toEqual(uninterrupted.log(5));
  });

  it("feeding makes the pet less hungry and adds a log line", () => {
    const stored = newStoredPet();
    const pet = createLivePet({
      stored: {
        ...stored,
        state: { ...stored.state, needs: { ...stored.state.needs, hunger: 30 } },
      },
      recentEvents: [],
    });
    const result = pet.interact("feed");
    expect(result).toMatchObject({ ok: true, worldChanged: false });
    expect(pet.state.needs.hunger).toBe(50);
    expect(pet.log(1)[0]?.text).toBe("Pebble was given a snack");
  });

  it("throwing its ball gives the pet a moment of fun, and moves nothing in the world", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    const before = pet.snapshot().world;
    const result = pet.interact("throwBall");
    expect(result).toMatchObject({ ok: true, worldChanged: false });
    expect(pet.snapshot().world).toEqual(before);
    expect(pet.log(1)[0]?.text).toBe("Pebble caught its ball");
  });

  it("won't throw its ball while it's busy playing with it", () => {
    const stored = newStoredPet();
    const action = stored.world.freeActions.find((a) => a.id === "play");
    if (!action) throw new Error("the starter world has no ball to play with");
    // Done on the spot, wherever it is: the commitment keeps the plain action.
    const { where, ...play } = action;
    expect(where).toBe("here");
    const playing: StoredPet = {
      ...stored,
      state: {
        ...stored.state,
        activity: {
          kind: "performing",
          commitment: { action: play, objectId: null, target: stored.state.position, path: [] },
          remainingSeconds: 60,
        },
      },
    };
    const pet = createLivePet({ stored: playing, recentEvents: [] });
    expect(pet.interact("throwBall")).toEqual({
      ok: false,
      error: "Pebble is already playing with its ball",
    });
  });

  it("catches up on missed time, up to the cap, then jumps the clock", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    const start = pet.simNowMs;
    const hungerBefore = pet.state.needs.hunger;
    const result = pet.catchUp(start + 30 * HOUR_MS, 24 * 3600);
    expect(result.simulatedSeconds).toBe(24 * 3600);
    expect(result.skippedSeconds).toBe(6 * 3600);
    expect(pet.simNowMs).toBe(start + 30 * HOUR_MS);
    expect(pet.state.needs.hunger).not.toBe(hungerBefore);
  });

  it("a short gap is simulated in full", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    const start = pet.simNowMs;
    const result = pet.catchUp(start + 90 * 60_000, 24 * 3600);
    expect(result).toMatchObject({ simulatedSeconds: 5400, skippedSeconds: 0 });
    expect(pet.simNowMs).toBe(start + 90 * 60_000);
  });

  it("takes the unsaved events once, then starts afresh", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    pet.interact("pet");
    expect(pet.takeUnsaved().events).toHaveLength(1);
    expect(pet.takeUnsaved().events).toHaveLength(0);
  });

  it("applies a new name and personality from the config", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [] });
    pet.applySettings("Mochi", { ...pet.state.personality, lazy: 1 });
    expect(pet.state.name).toBe("Mochi");
    expect(pet.state.personality.lazy).toBe(1);
    expect(pet.takeUnsaved().pet.state.name).toBe("Mochi");
  });
});
