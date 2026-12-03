import { describe, expect, it } from "vitest";
import { summarizeActivities } from "./describe.ts";
import type { BrainEvent } from "./events.ts";
import { createPet } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { simulate } from "./simulate.ts";
import { createStarterWorld } from "./starter-world.ts";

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
