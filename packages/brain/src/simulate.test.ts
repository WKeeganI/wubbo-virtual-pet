import { describe, expect, it } from "vitest";
import { hourOfDay } from "./clock.ts";
import { summarizeActivities } from "./describe.ts";
import { EMPTY_MEMORY, favourite } from "./memory.ts";
import type { PetState } from "./pet.ts";
import { createRng } from "./rng.ts";
import { rankOptions } from "./scoring.ts";
import type { BrainEvent } from "./events.ts";
import { createPet } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { simulate } from "./simulate.ts";
import { createStarterWorld } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import { actionKey } from "./world.ts";

const world = createStarterWorld();
const DAY = 24 * 3600;
const SEEDS = [1, 2, 3, 42, 1234];

function runDay(seed: number, personality: Partial<Personality> = {}) {
  return simulate({
    pet: createPet({ name: "Testy", personality }),
    world,
    seed,
    durationSeconds: DAY,
    startMs: 7 * 3600 * 1000,
  });
}

function secondsOf(events: readonly BrainEvent[], actionIds: readonly string[]): number {
  return events.reduce(
    (sum, e) =>
      e.type === "finished" && actionIds.includes(e.actionId) ? sum + e.durationSeconds : sum,
    0,
  );
}

describe("a simulated day", () => {
  it.each(SEEDS)("looks believable (seed %i): eats, sleeps, and no need ever runs out", (seed) => {
    const { events } = runDay(seed);
    const meals = events.filter((e) => e.type === "finished" && e.actionId === "eat").length;
    expect(meals).toBeGreaterThanOrEqual(3);
    expect(secondsOf(events, ["sleep", "nap"])).toBeGreaterThanOrEqual(4 * 3600);
    expect(events.filter((e) => e.type === "needEmpty")).toEqual([]);
  });

  it.each(SEEDS)("does a bit of everything (seed %i)", (seed) => {
    const done = new Set(summarizeActivities(runDay(seed).events).map((a) => a.label));
    for (const label of [
      "eating from the bowl",
      "sleeping in the house",
      "splashing in the pond",
      "chatting with the birds in the tree",
    ]) {
      expect(done).toContain(label);
    }
    // Something for fun: the ball, or pottering about in the shed.
    expect(done.has("playing with the ball") || done.has("pottering about in the shed")).toBe(true);
  });

  it("a lazy pet spends more of its day resting and less on the move than an average one", () => {
    const resting = ["sleep", "nap", "sit"];
    const onTheMove = ["wander", "play"];
    for (const seed of SEEDS) {
      const average = runDay(seed).events;
      const lazy = runDay(seed, { lazy: 1 }).events;
      expect(secondsOf(lazy, resting)).toBeGreaterThan(secondsOf(average, resting));
      expect(secondsOf(lazy, onTheMove)).toBeLessThan(secondsOf(average, onTheMove));
    }
  });

  it.each(SEEDS)(
    "two pets with the same seed but opposite personalities spend their days differently (seed %i)",
    (seed) => {
      const sociable = runDay(seed, { sociable: 1, curious: -1 }).events;
      const curious = runDay(seed, { curious: 1, sociable: -1 }).events;
      expect(secondsOf(sociable, ["chat"])).toBeGreaterThan(2 * secondsOf(curious, ["chat"]));
      expect(secondsOf(curious, ["wander"])).toBeGreaterThan(2 * secondsOf(sociable, ["wander"]));
    },
  );

  it("records a snapshot of the needs every hour", () => {
    expect(runDay(1).snapshots).toHaveLength(25);
  });
});

describe("hiding in the long grass", () => {
  it.each(SEEDS)("a playful pet hides in the long grass most days (seed %i)", (seed) => {
    const { events } = runDay(seed, { playful: 1 });
    expect(secondsOf(events, ["hide"])).toBeGreaterThan(0);
  });

  it("a playful pet spends longer hiding than a lazy one, and still plays with the ball", () => {
    const total = (personality: Partial<Personality>, ids: string[]) =>
      SEEDS.reduce((sum, seed) => sum + secondsOf(runDay(seed, personality).events, ids), 0);
    expect(total({ playful: 1 }, ["hide"])).toBeGreaterThan(total({ lazy: 1 }, ["hide"]) * 3);
    expect(total({ playful: 1 }, ["play"])).toBeGreaterThan(0);
  });
});

describe("a simulated week", () => {
  const WEEK = 7 * DAY;

  it.each(SEEDS)(
    "the pet develops a favourite thing, and it draws the pet more than it would a newborn (seed %i)",
    (seed) => {
      const { state } = simulate({
        pet: createPet({ name: "Testy" }),
        world,
        seed,
        durationSeconds: WEEK,
        startMs: 7 * 3600 * 1000,
      });
      const top = favourite(state.memory, DEFAULT_TUNING);
      expect(top).not.toBeNull();

      // The same needs, place and moment, with and without the week's memories.
      const noon = 7 * 24 * 3_600_000 + 12 * 3_600_000;
      const scoreOf = (pet: PetState) =>
        rankOptions(pet, world, { ...DEFAULT_TUNING, jitter: 0 }, createRng(1), noon).find(
          (o) => actionKey(o.commitment.objectId, o.commitment.action.id) === top?.key,
        )?.score ?? -Infinity;
      const newborn = { ...state, memory: EMPTY_MEMORY };
      expect(scoreOf(state)).toBeGreaterThan(scoreOf(newborn));
    },
  );

  it.each(SEEDS)("the pet sleeps once a night, in the evening (seed %i)", (seed) => {
    const { events } = simulate({
      pet: createPet({ name: "Testy" }),
      world,
      seed,
      durationSeconds: WEEK,
      startMs: 7 * 3600 * 1000,
    });
    const bedtimes = events.flatMap((e) =>
      e.type === "started" && e.actionId === "sleep" ? [hourOfDay(e.atMs)] : [],
    );
    expect(bedtimes).toHaveLength(7);
    for (const hour of bedtimes) {
      expect(hour).toBeGreaterThanOrEqual(19);
      expect(hour).toBeLessThan(24);
    }
  });

  it("a pet's personality decides what becomes its favourite", () => {
    const favouriteOf = (personality: Partial<Personality>) =>
      favourite(
        simulate({
          pet: createPet({ name: "Testy", personality }),
          world,
          seed: 42,
          durationSeconds: WEEK,
        }).state.memory,
        DEFAULT_TUNING,
      )?.key;
    expect(favouriteOf({ playful: 1 })).toBe("ball.play");
    expect(favouriteOf({ sociable: 1 })).toBe("tree.chat");
    // Curiosity is about exploring: wandering, or pottering about in the shed.
    expect(["wander", "shed.potter"]).toContain(favouriteOf({ curious: 1 }));
    expect(favouriteOf({ tidy: 1 })).toBe("pond.bathe");
  });
});
