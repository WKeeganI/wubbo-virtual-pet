import { describe, expect, it } from "vitest";
import { observe } from "./day.ts";
import { newDay } from "./digest.ts";
import type { BrainEvent } from "./events.ts";
import { interact } from "./interactions.ts";
import { createPet } from "./pet.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const tuning = DEFAULT_TUNING;
const HOUR_MS = 3_600_000;

const starts = (actionId: string, atMs: number): BrainEvent => ({
  type: "started",
  atMs,
  actionId,
  label: `${actionId}ing in the house`,
  objectId: "house",
});
const goesToSleep = (atMs: number) => starts("sleep", atMs);
/** Something done during the day, so there's a day worth a digest. */
const playsAt = (atMs: number): BrainEvent => ({
  type: "finished",
  atMs,
  actionId: "play",
  label: "playing with its ball",
  objectId: null,
  key: "play",
  tags: ["play"],
  durationSeconds: 900,
  feeling: 0,
});

describe("the pet's day", () => {
  it("starts with the pet's first tick", () => {
    const { state } = observe(createPet({ name: "Pebble" }), [], 5000, tuning);
    expect(state.today.startedMs).toBe(5000);
  });

  it("ends when the pet goes to sleep: memories are sorted and a new day begins", () => {
    const pet = interact(createPet({ name: "Pebble" }), "pet", 1000).state;
    expect(pet.memory.shortTerm).toHaveLength(1);

    const { state, events } = observe(pet, [goesToSleep(10 * HOUR_MS)], 10 * HOUR_MS, tuning);
    const ended = events.find((e) => e.type === "dayEnded");
    expect(ended).toMatchObject({ reason: "sleep", atMs: 10 * HOUR_MS });
    expect(state.memory.shortTerm).toEqual([]);
    expect(state.memory.longTerm.map((m) => m.label)).toEqual(["got a pat"]);
    expect(state.today.startedMs).toBe(10 * HOUR_MS);
  });

  it("a nap doesn't end the day", () => {
    const nap = starts("nap", HOUR_MS);
    const { events } = observe(createPet({ name: "Pebble" }), [nap], HOUR_MS, tuning);
    expect(events.some((e) => e.type === "dayEnded")).toBe(false);
  });

  it("a pet that goes too long without sleep gets its day ended anyway", () => {
    const pet = { ...createPet({ name: "Pebble" }), today: newDay(0) };
    const endMs = tuning.longestDaySeconds * 1000;
    const { events } = observe(pet, [], endMs, tuning);
    expect(events).toEqual([expect.objectContaining({ type: "dayEnded", reason: "longDay" })]);
  });

  it("a pet born late in the evening that goes straight to bed waits for a real day's digest", () => {
    const born = observe(
      createPet({ name: "Pebble" }),
      [goesToSleep(23 * HOUR_MS)],
      23 * HOUR_MS,
      tuning,
    );
    expect(born.events.some((e) => e.type === "dayEnded")).toBe(false);
  });

  it("a pet born in the night that goes straight to sleep gets one digest for day 1, not two", () => {
    // Born at 2 am, before its first dawn: that sleep is still the night it was born.
    const born = observe(
      createPet({ name: "Pebble" }),
      [goesToSleep(2 * HOUR_MS)],
      2 * HOUR_MS,
      tuning,
    );
    expect(born.events.some((e) => e.type === "dayEnded")).toBe(false);

    const evening = observe(
      born.state,
      [playsAt(20 * HOUR_MS), goesToSleep(21 * HOUR_MS)],
      21 * HOUR_MS,
      tuning,
    );
    const ended = evening.events.find((e) => e.type === "dayEnded");
    expect(ended?.type === "dayEnded" && ended.digest.day).toBe(1);
  });

  it("dozing off again before dawn is the same night, so it doesn't end another day", () => {
    const first = observe(
      createPet({ name: "Pebble" }),
      [playsAt(20 * HOUR_MS), goesToSleep(21 * HOUR_MS)],
      21 * HOUR_MS,
      tuning,
    );
    // Awake at half past three, back to sleep at four: still day 1's night.
    const again = observe(
      first.state,
      [playsAt(27 * HOUR_MS), goesToSleep(28 * HOUR_MS)],
      28 * HOUR_MS,
      tuning,
    );
    expect(again.events.some((e) => e.type === "dayEnded")).toBe(false);

    const nextEvening = observe(
      again.state,
      [playsAt(40 * HOUR_MS), goesToSleep(45 * HOUR_MS)],
      45 * HOUR_MS,
      tuning,
    );
    const ended = nextEvening.events.find((e) => e.type === "dayEnded");
    expect(ended?.type === "dayEnded" && ended.digest.day).toBe(2);
  });
});
