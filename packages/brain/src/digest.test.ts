import { describe, expect, it } from "vitest";
import { buildDigest, digestTitle, newDay, tally, type DigestFacts, type Today } from "./digest.ts";
import { digestStory, writeDigest } from "./digest-story.ts";
import { hear } from "./hear.ts";
import type { Decision } from "./scoring.ts";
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

  it("follows where it went, and its first visits", () => {
    const today = dayOf([
      { type: "arrived", atMs: 0, biome: "forest", first: false },
      { type: "arrived", atMs: 0, biome: "desert", first: true },
      { type: "arrived", atMs: 0, biome: "desert", first: false },
    ]);
    expect(today.places).toEqual(["forest", "desert"]);
    expect(today.firsts).toEqual(["desert"]);
  });

  it("notes what it did in the rain, but not what it did in spite of it in the open", () => {
    const decided = (label: string, weather: number): BrainEvent => {
      // Only the parts the tally reads; the rest of a decision doesn't matter here.
      const decision = {
        label,
        falling: "rain",
        breakdown: { weather, travelSeconds: 0 },
      } as unknown as Decision;
      return { type: "decided", atMs: 0, decision };
    };
    const today = dayOf([
      decided("sitting under its umbrella", 0),
      decided("chatting with the birds in a tree", -0.01),
      decided("wandering around", 0.015),
      decided("sitting under its umbrella", 0),
    ]);
    expect(today.weather).toEqual([
      { falling: "rain", label: "sitting under its umbrella" },
      { falling: "rain", label: "chatting with the birds in a tree" },
    ]);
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

describe("the digest's facts about its life so far", () => {
  const today = (events: BrainEvent[]) => dayOf(events);
  const row = finished("row", "rowing its boat on the lake", 1500, ["play"]);
  const lifetime = (count: number, metres = 0) => ({
    metres,
    activities: {
      sit: { count: 40, label: "sitting and watching the world" },
      ...(count > 0 ? { row: { count, label: "rowing its boat on the lake" } } : {}),
    },
  });
  const context = (count: number, metres = 0) => ({
    lifetime: lifetime(count, metres),
    likesBefore: [],
    likesAfter: [],
    travels: { biome: null, arrivedMs: 0, lastSeen: {} },
  });

  it("doesn't call everything new on its very first day", () => {
    const firstDay = buildDigest(today([row]), 23 * HOUR_MS, noNight, DEFAULT_TUNING);
    expect(firstDay.tried).toEqual([]);
  });

  it("knows what it tried for the first time, and what's still a rare treat", () => {
    const first = buildDigest(today([row]), 23 * HOUR_MS, noNight, DEFAULT_TUNING, context(0));
    expect(first.tried).toEqual(["rowing its boat on the lake"]);
    expect(first.rare).toEqual([]);
    const third = buildDigest(today([row]), 23 * HOUR_MS, noNight, DEFAULT_TUNING, context(2));
    expect(third.tried).toEqual([]);
    expect(third.rare).toEqual([{ label: "rowing its boat on the lake", count: 3 }]);
  });

  it("celebrates lifetime milestones it passed today", () => {
    const walked = { ...today([row]), metres: 300 };
    const facts = buildDigest(walked, 23 * HOUR_MS, noNight, DEFAULT_TUNING, context(49, 800));
    expect(facts.milestones).toEqual([
      { kind: "walked", km: 1 },
      { kind: "activity", label: "rowing its boat on the lake", count: 50 },
    ]);
  });

  it("notices when it made up its mind about something, either way", () => {
    const facts = buildDigest(today([]), 23 * HOUR_MS, noNight, DEFAULT_TUNING, {
      ...context(0),
      likesBefore: [
        { key: "swim", label: "swimming", like: 0.1 },
        { key: "fish", label: "fishing", like: 0 },
      ],
      likesAfter: [
        { key: "swim", label: "swimming", like: 0.2 },
        { key: "fish", label: "fishing", like: -0.12 },
      ],
    });
    expect(facts.opinions).toEqual([
      { label: "swimming", likes: true },
      { label: "fishing", likes: false },
    ]);
  });

  it("longs for the biome it has missed for days, or is curious about one it's never seen", () => {
    const at = 10 * 24 * HOUR_MS;
    const missing = buildDigest(today([]), at, noNight, DEFAULT_TUNING, {
      ...context(0),
      travels: {
        biome: "town",
        arrivedMs: 0,
        lastSeen: { town: at, forest: at, beach: at, snow: at - 4 * 24 * HOUR_MS, desert: at },
      },
    });
    expect(missing.longing).toEqual({ biome: "snow", days: 4 });
    const curious = buildDigest(today([]), at, noNight, DEFAULT_TUNING, {
      ...context(0),
      travels: { biome: "forest", arrivedMs: 0, lastSeen: { town: at, forest: at } },
    });
    expect(curious.longing).toEqual({ biome: "desert", days: null });
  });
});

describe("the Daily Digest", () => {
  const facts: DigestFacts = {
    day: 3,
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
    metres: 2400,
    places: ["forest", "beach"],
    firsts: [],
    weather: [],
    tried: [],
    rare: [],
    opinions: [],
    longing: null,
    milestones: [],
    mostWanted: null,
    leastWanted: null,
    kindWords: 0,
    topQuestion: null,
    spotted: [],
    granted: [],
    changes: [],
  };
  const texts = (f: DigestFacts) => digestStory(f, "Pebble").lines.map((line) => line.text);

  it("ends with what it ate and how it slept, by the pet's own name", () => {
    expect(texts(facts).at(-1)).toBe("Pebble ate 4 times and slept 6h.");
  });

  it("tells the story of the day: where it went, how far, its new favourite, its visitors", () => {
    const lines = texts(facts).join(" ");
    expect(lines).toMatch(/2\.4 km.*through the forest to the beach/);
    expect(lines).toContain("New favourite thing: playing with the ball!");
    expect(lines).toContain("Visitors brought 2 snacks and 1 pat.");
    expect(lines).toContain("Got hungry in the afternoon and tired at night.");
  });

  it("leads with what was most notable: firsts and milestones before the everyday", () => {
    const big: DigestFacts = {
      ...facts,
      firsts: ["desert"],
      milestones: [{ kind: "walked", km: 10 }],
    };
    const [first, second] = texts(big);
    expect(first).toBe("Passed 10 km walked in its life!");
    expect(second).toMatch(/the desert for the (very )?first time!/);
    expect(digestStory(big, "Pebble").headline).toMatch(/day of firsts$/);
  });

  it("never shows more than seven lines, but keeps every number in the details", () => {
    const busy: DigestFacts = {
      ...facts,
      firsts: ["desert"],
      tried: ["rowing its boat on the lake"],
      milestones: [{ kind: "walked", km: 10 }],
      opinions: [{ label: "fishing", likes: false }],
      weather: [{ falling: "rain", label: "sitting under its umbrella" }],
      longing: { biome: "snow", days: 3 },
    };
    const story = digestStory(busy, "Pebble");
    expect(story.lines.length).toBe(7);
    expect(story.details).toContain(
      "Spent the most time wandering around (3h 20m) and chatting with the birds in the tree (1h).",
    );
  });

  it("names the weather in the headline when it rained or snowed on the pet", () => {
    const wet: DigestFacts = {
      ...facts,
      places: [],
      metres: 0,
      weather: [{ falling: "rain", label: "sitting under its umbrella" }],
    };
    expect(digestStory(wet, "Pebble").headline).toMatch(/^A rainy day/);
    expect(texts(wet).join(" ")).toContain("sitting under its umbrella");
  });

  it("says the same about the same day, and phrases things differently on other days", () => {
    expect(writeDigest(facts, "Pebble")).toBe(writeDigest(facts, "Pebble"));
    const days = Array.from({ length: 12 }, (_, d) =>
      writeDigest({ ...facts, day: d + 8 }, "Pebble"),
    );
    expect(new Set(days).size).toBeGreaterThan(1);
  });

  it("celebrates special days of its life", () => {
    const hundredth = digestStory({ ...facts, day: 100 }, "Pebble");
    expect(hundredth.headline).toBe("A big day: day 100!");
    expect(hundredth.lines[0]?.text).toBe(
      "Day 100! Pebble has been roaming the planet for 100 days.",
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
    const story = digestStory({ ...quiet, metres: 0, places: [] }, "Pebble");
    expect(story.headline).toMatch(/^A (quiet|gentle|peaceful) day$/);
    expect(story.lines).toEqual([{ emoji: "🍽️", text: "Pebble ate once and didn't sleep." }]);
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
      const story = digestStory(digest, "Mochi");
      expect(story.lines.at(-1)?.text.startsWith("Mochi ")).toBe(true);
      expect(writeDigest(digest, "Mochi")).not.toContain("Wubbo");
    }
  });
});

describe("what visitors said, in the Daily Digest", () => {
  const playful = createPet({ name: "Pebble", personality: { playful: 1 } });
  const world = createStarterWorld();
  /** A day in which visitors said these things to the pet. */
  const dayHearing = (said: { shape: string; words: string[] }[]) => {
    let pet = { ...playful, today: newDay(7 * HOUR_MS) };
    const events: BrainEvent[] = [];
    for (const one of said) {
      const result = hear(pet, one, world, 10 * HOUR_MS, 0);
      if (!result.ok) throw new Error(result.error);
      pet = result.state;
      events.push(result.event);
    }
    return buildDigest(pet.today, 22 * HOUR_MS, noNight, DEFAULT_TUNING);
  };

  it("names the most and least wanted, how many asked, and what the pet thinks", () => {
    const facts = dayHearing([
      { shape: "should", words: ["build-a-snowman"] },
      { shape: "should", words: ["build-a-snowman"] },
      { shape: "there-should-be", words: ["a-castle", "place-the-deep-forest"] },
      { shape: "doesnt-like", words: ["here-the-rain"] },
    ]);
    expect(facts.mostWanted).toEqual({ about: "build a snowman", count: 2, opinion: "loves" });
    expect(facts.leastWanted).toMatchObject({ about: "the rain", count: 1 });
    const lines = digestStory(facts, "Pebble").lines.map((l) => l.text);
    expect(lines).toContain(
      "Most wanted today: build a snowman (2 visitors asked). Pebble loves the idea!",
    );
  });

  it("counts kind words, and tells the question asked most with its answer", () => {
    const facts = dayHearing([
      { shape: "compliment", words: ["compliment-cute"] },
      { shape: "compliment", words: ["compliment-fluffy"] },
      { shape: "favourite", words: ["topic-food"] },
    ]);
    expect(facts.kindWords).toBe(2);
    expect(facts.topQuestion?.sentence).toBe("What's your favourite food?");
    const lines = digestStory(facts, "Pebble").lines.map((l) => l.text);
    expect(lines).toContain("2 visitors said kind things. Pebble is walking a little taller.");
    expect(lines.some((l) => l.startsWith("Asked most: “What's your favourite food?”"))).toBe(true);
  });

  it("says nothing about visitors on a day nobody said anything", () => {
    const facts = dayHearing([]);
    expect([facts.mostWanted, facts.leastWanted, facts.topQuestion]).toEqual([null, null, null]);
    expect(facts.kindWords).toBe(0);
  });
});
