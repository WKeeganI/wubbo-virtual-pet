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

const fixedRandom = () => 0.75;

describe("live pet", () => {
  it("advances in whole steps up to the target time and keeps a log", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [], random: fixedRandom });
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
    const uninterrupted = createLivePet({ stored: created, recentEvents: [], random: fixedRandom });
    uninterrupted.advanceTo(start + 2 * HOUR_MS, 1);

    // Another runs for one hour, is saved, "restarts" from the database and runs one more.
    const first = createLivePet({ stored: created, recentEvents: [], random: fixedRandom });
    first.advanceTo(start + HOUR_MS, 1);
    const { pet, events } = first.takeUnsaved();
    store.save(pet, events, BORN + HOUR_MS);

    const reloaded = store.loadFirst();
    if (!reloaded) throw new Error("the pet wasn't saved");
    const second = createLivePet({
      stored: reloaded,
      recentEvents: store.recentEvents(reloaded.id, 200),
      random: fixedRandom,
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
      random: fixedRandom,
    });
    const result = pet.interact("feed");
    expect(result).toMatchObject({ ok: true, worldChanged: false });
    expect(pet.state.needs.hunger).toBe(50);
    expect(pet.log(1)[0]?.text).toBe("Pebble was given a snack");
  });

  it("throwing the ball moves it within the garden", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [], random: fixedRandom });
    const before = pet.snapshot().world.objects.find((o) => o.id === "ball")?.position;
    const result = pet.interact("throwBall");
    const after = pet.snapshot().world.objects.find((o) => o.id === "ball")?.position;
    expect(result).toMatchObject({ ok: true, worldChanged: true });
    expect(after).not.toEqual(before);
    const halfSize = pet.snapshot().world.halfSize;
    expect(Math.abs(after?.x ?? Infinity)).toBeLessThanOrEqual(halfSize);
    expect(Math.abs(after?.z ?? Infinity)).toBeLessThanOrEqual(halfSize);
  });

  it("won't throw the ball while the pet is playing with it", () => {
    const stored = newStoredPet();
    const ball = stored.world.objects.find((o) => o.id === "ball");
    const action = ball?.actions[0];
    if (!ball || !action) throw new Error("the starter world has no ball to play with");
    const playing: StoredPet = {
      ...stored,
      state: {
        ...stored.state,
        activity: {
          kind: "performing",
          commitment: { action, objectId: "ball", target: ball.position, path: [] },
          remainingSeconds: 60,
        },
      },
    };
    const pet = createLivePet({ stored: playing, recentEvents: [], random: fixedRandom });
    expect(pet.interact("throwBall")).toEqual({
      ok: false,
      error: "Pebble has the ball right now",
    });
  });

  it("catches up on missed time, up to the cap, then jumps the clock", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [], random: fixedRandom });
    const start = pet.simNowMs;
    const hungerBefore = pet.state.needs.hunger;
    const result = pet.catchUp(start + 30 * HOUR_MS, 24 * 3600);
    expect(result.simulatedSeconds).toBe(24 * 3600);
    expect(result.skippedSeconds).toBe(6 * 3600);
    expect(pet.simNowMs).toBe(start + 30 * HOUR_MS);
    expect(pet.state.needs.hunger).not.toBe(hungerBefore);
  });

  it("a short gap is simulated in full", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [], random: fixedRandom });
    const start = pet.simNowMs;
    const result = pet.catchUp(start + 90 * 60_000, 24 * 3600);
    expect(result).toMatchObject({ simulatedSeconds: 5400, skippedSeconds: 0 });
    expect(pet.simNowMs).toBe(start + 90 * 60_000);
  });

  it("takes the unsaved events once, then starts afresh", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [], random: fixedRandom });
    pet.interact("pet");
    expect(pet.takeUnsaved().events).toHaveLength(1);
    expect(pet.takeUnsaved().events).toHaveLength(0);
  });

  it("applies a new name and personality from the config", () => {
    const pet = createLivePet({ stored: newStoredPet(), recentEvents: [], random: fixedRandom });
    pet.applySettings("Mochi", { ...pet.state.personality, lazy: 1 });
    expect(pet.state.name).toBe("Mochi");
    expect(pet.state.personality.lazy).toBe(1);
    expect(pet.takeUnsaved().pet.state.name).toBe("Mochi");
  });
});
