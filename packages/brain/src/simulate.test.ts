import { describe, expect, it } from "vitest";
import { summarizeActivities } from "./describe.ts";
import { favourite } from "./memory.ts";
import type { BrainEvent } from "./events.ts";
import { createPet } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { simulate } from "./simulate.ts";
import { createStarterWorld } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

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
      "sleeping in the bed",
      "playing with the ball",
      "splashing in the pond",
      "chatting with the birds in the tree",
    ]) {
      expect(done).toContain(label);
    }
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

describe("a simulated week", () => {
  const WEEK = 7 * DAY;

  /** Time spent on an action on one day of the week (0 is the first). */
  function secondsOnDay(events: readonly BrainEvent[], key: string, day: number): number {
    const from = (7 * 3600 + day * DAY) * 1000;
    const to = from + DAY * 1000;
    return events.reduce(
      (sum, e) =>
        e.type === "finished" && e.key === key && e.atMs >= from && e.atMs < to
          ? sum + e.durationSeconds
          : sum,
      0,
    );
  }

  it.each(SEEDS)(
    "the pet develops a favourite thing and does it more by the end (seed %i)",
    (seed) => {
      const { state, events } = simulate({
        pet: createPet({ name: "Testy" }),
        world,
        seed,
        durationSeconds: WEEK,
        startMs: 7 * 3600 * 1000,
      });
      const top = favourite(state.memory, DEFAULT_TUNING);
      expect(top).not.toBeNull();
      const key = top?.key ?? "";
      expect(secondsOnDay(events, key, 6)).toBeGreaterThan(secondsOnDay(events, key, 0));
    },
  );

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
    expect(favouriteOf({ curious: 1 })).toBe("wander");
    expect(favouriteOf({ tidy: 1 })).toBe("pond.bathe");
  });
});
