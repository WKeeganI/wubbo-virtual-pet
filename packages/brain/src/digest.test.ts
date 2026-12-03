import { describe, expect, it } from "vitest";
import {
  buildDigest,
  digestTitle,
  newDay,
  tally,
  writeDigest,
  type DigestFacts,
  type Today,
} from "./digest.ts";
import type { BrainEvent } from "./events.ts";
import { createPet } from "./pet.ts";
import { simulate } from "./simulate.ts";
import { createStarterWorld } from "./starter-world.ts";
import type { ActionTag } from "./world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const HOUR_MS = 3_600_000;

function finished(key: string, label: string, seconds: number, tags: ActionTag[]): BrainEvent {
  return {
    type: "finished",
    atMs: 0,
    actionId: key.split(".").at(-1) ?? key,
    label,
    objectId: null,
    key,
    tags,
    durationSeconds: seconds,
    feeling: 0,
  };
}

const noNight = { kept: [], favourite: null, newFavourite: false };

function dayOf(events: BrainEvent[], startedMs = 7 * HOUR_MS): Today {
  return events.reduce(tally, newDay(startedMs));
}

describe("today's tally", () => {
  it("adds up time and count for each activity", () => {
    const today = dayOf([
      finished("bowl.eat", "eating", 360, ["food"]),
      finished("bowl.eat", "eating", 360, ["food"]),
      finished("sit", "sitting", 300, ["rest"]),
    ]);
    expect(today.activities).toEqual([
      { key: "bowl.eat", label: "eating", tags: ["food"], count: 2, seconds: 720 },
      { key: "sit", label: "sitting", tags: ["rest"], count: 1, seconds: 300 },
    ]);
  });

  it("counts visitors and remembers when needs ran low", () => {
    const today = dayOf([
      { type: "interacted", atMs: 0, kind: "pet", label: "got a pat" },
      { type: "interacted", atMs: 0, kind: "pet", label: "got a pat" },
      { type: "needLow", atMs: 14 * HOUR_MS, need: "hunger", value: 19 },
    ]);
    expect(today.visitors).toEqual({ feed: 0, pet: 2, throwBall: 0 });
    expect(today.lowNeeds).toEqual([{ need: "hunger", atMs: 14 * HOUR_MS }]);
  });
});

describe("the digest's facts", () => {
  it("counts meals and proper sleep, and lists activities by time spent", () => {
    const today = dayOf([
      finished("house.sleep", "sleeping in the house", 6 * 3600, ["rest"]),
      finished("bowl.eat", "eating from the bowl", 360, ["food"]),
      finished("bowl.eat", "eating from the bowl", 360, ["food"]),
      finished("house.nap", "napping in the house", 2700, ["rest"]),
    ]);
    const facts = buildDigest(today, 23 * HOUR_MS, noNight, DEFAULT_TUNING);
    expect(facts.meals).toBe(2);
    expect(facts.sleptSeconds).toBe(6 * 3600);
    expect(facts.activities.map((a) => a.label)).toEqual([
      "sleeping in the house",
      "napping in the house",
      "eating from the bowl",
    ]);
    expect(facts.fromMs).toBe(7 * HOUR_MS);
    expect(facts.day).toBe(1);
    expect(facts.toMs).toBe(23 * HOUR_MS);
  });
});

describe("the plain digest", () => {
  const facts: DigestFacts = {
    day: 1,
    fromMs: 7 * HOUR_MS,
    toMs: 23 * HOUR_MS,
    meals: 4,
    sleptSeconds: 6 * 3600,
    activities: [
      { label: "wandering around", count: 20, seconds: 3 * 3600 + 20 * 60 },
      { label: "chatting with the birds in the tree", count: 5, seconds: 3600 },
    ],
    lowNeeds: [
      { need: "hunger", atMs: 14 * HOUR_MS },
      { need: "hunger", atMs: 20 * HOUR_MS },
      { need: "energy", atMs: 22 * HOUR_MS },
    ],
    emptyNeeds: [],
    visitors: { feed: 2, pet: 1, throwBall: 0 },
    highlights: [
      { atMs: 0, kind: "activity", key: "ball.play", label: "playing with the ball", feeling: 0.9 },
    ],
    favourite: { key: "ball.play", label: "playing with the ball", like: 0.4 },
    newFavourite: true,
  };

  it("states the day's facts in plain sentences, with the pet's own name", () => {
    expect(writeDigest(facts, "Pebble")).toBe(
      "Pebble ate 4 times and slept 6h. " +
        "Spent the most time wandering around (3h 20m) and chatting with the birds in the tree (1h). " +
        "Got hungry in the afternoon and tired at night. " +
        "Visitors brought 2 snacks and 1 pat. " +
        "Will remember: loved playing with the ball. " +
        "New favourite thing: playing with the ball!",
    );
  });

  it("counts a late night as part of the day before", () => {
    const lateNight = buildDigest(newDay(0), 24 * HOUR_MS + HOUR_MS, noNight, DEFAULT_TUNING);
    expect(lateNight.day).toBe(1);
    const nextEvening = buildDigest(
      newDay(0),
      24 * HOUR_MS + 21 * HOUR_MS,
      noNight,
      DEFAULT_TUNING,
    );
    expect(nextEvening.day).toBe(2);
  });

  it("is titled with the pet's own name", () => {
    expect(digestTitle("Pebble")).toBe("Pebble's Daily Digest");
  });

  it("keeps it short on a quiet day", () => {
    const quiet: DigestFacts = {
      ...facts,
      meals: 1,
      sleptSeconds: 0,
      activities: [],
      lowNeeds: [],
      visitors: { feed: 0, pet: 0, throwBall: 0 },
      highlights: [],
      favourite: null,
      newFavourite: false,
    };
    expect(writeDigest(quiet, "Pebble")).toBe("Pebble ate once and didn't sleep.");
  });

  it("a simulated pet gets a digest each time it goes to sleep, written about it by name", () => {
    const { events } = simulate({
      pet: createPet({ name: "Mochi" }),
      world: createStarterWorld(),
      seed: 42,
      durationSeconds: 3 * 24 * 3600,
    });
    const digests = events.flatMap((e) => (e.type === "dayEnded" ? [e.digest] : []));
    expect(digests.length).toBeGreaterThanOrEqual(2);
    for (const digest of digests) {
      const text = writeDigest(digest, "Mochi");
      expect(text.startsWith("Mochi ")).toBe(true);
      expect(text).not.toContain("Wubbo");
    }
  });
});
