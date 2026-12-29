import type { BrainEvent } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../db/database.ts";
import { createNewPet } from "./new-pet.ts";
import { createPetStore, KEEP_EVENTS_MS, onePerDay } from "./pet-store.ts";
import type { DigestEntry } from "@wubbo/shared";

/** The end of a day, with an empty digest for `day` from `fromMs` to `toMs`. */
const ended = (toMs: number, day = 1, fromMs = 0): BrainEvent => ({
  type: "dayEnded",
  atMs: toMs,
  reason: "sleep",
  digest: {
    day,
    fromMs,
    toMs,
    meals: 0,
    sleptSeconds: 0,
    activities: [],
    lowNeeds: [],
    emptyNeeds: [],
    visitors: { feed: 0, pet: 0, throwBall: 0 },
    highlights: [],
    favourite: null,
    newFavourite: false,
    metres: 0,
    places: [],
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
  },
});

const NOW = new Date(2026, 11, 3, 14, 5).getTime();

function freshStore() {
  return createPetStore(openDatabase(":memory:"));
}

describe("pet store", () => {
  it("saves the current form, earlier traits and a partly grown feature across restarts", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Wubbo", seed: 42, personality: {}, nowMs: NOW }),
      NOW,
    );
    const looks = {
      ...pet.state.looks,
      nights: 20,
      growth: { tide: 7, sun: 6 },
      recentHabits: ["sun", "sun", "sun", "sun", "sun", "sun"],
      form: "tide",
      features: [{ kind: "sun", stage: 2 }],
      pastFeatures: ["bloom"],
    } as const;
    store.save({ ...pet, state: { ...pet.state, looks } }, [], NOW + 1000);
    expect(store.loadFirst()?.state.looks).toEqual(looks);
  });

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

  it("writes the world only when it's a different one, to spare the SD card", () => {
    const db = openDatabase(":memory:");
    const store = createPetStore(db);
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 42, nowMs: NOW }),
      NOW,
    );
    // Mark the world as stored, behind the store's back, to see whether a save rewrites it.
    const marker = JSON.stringify({ ...pet.world, version: -1 });
    const mark = () => db.$client.prepare("UPDATE pets SET world = ?").run(marker);
    const storedVersion = () =>
      (
        JSON.parse(
          (db.$client.prepare("SELECT world FROM pets").get() as { world: string }).world,
        ) as { version: number }
      ).version;

    mark();
    store.save({ ...pet, simNowMs: pet.simNowMs + 30_000 }, [], NOW);
    expect(storedVersion()).toBe(-1); // the same world: left alone

    store.save({ ...pet, world: { ...pet.world } }, [], NOW);
    expect(storedVersion()).toBe(pet.world.version); // a different world: written
  });

  it("a pet saved without rewriting its world still loads back whole", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 42, nowMs: NOW }),
      NOW,
    );
    const later = { ...pet, simNowMs: pet.simNowMs + 30_000 };
    store.save(later, [], NOW);
    expect(store.loadFirst()).toEqual(later);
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

  it("returns the latest events of one kind, however many others came after", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    const said = (n: number): BrainEvent => ({
      type: "heard",
      atMs: n * 1000,
      shape: "compliment",
      words: ["compliment-cute"],
      sentence: `You're cute! (${n.toString()})`,
      opinion: null,
      reply: "Thank you!",
    });
    const pat = (n: number): BrainEvent => ({
      type: "interacted",
      atMs: n * 1000,
      kind: "pet",
      label: "got a pat",
    });
    // Two things said, then a long busy stretch of other things.
    store.save(pet, [said(1), said(2), ...Array.from({ length: 300 }, (_, i) => pat(3 + i))], NOW);
    expect(store.recentEvents(pet.id, 200).some((e) => e.type === "heard")).toBe(false);
    expect(store.recentEvents(pet.id, 30, "heard").map((e) => e.atMs)).toEqual([1000, 2000]);
  });

  it("refuses to load saved state that the brain no longer understands", () => {
    const db = openDatabase(":memory:");
    const store = createPetStore(db);
    store.create(createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }), NOW);
    db.$client.exec(`UPDATE pets SET state = '{"name":"Pebble"}'`);
    expect(() => store.loadFirst()).toThrow();
  });
});

describe("Daily Digests", () => {
  it("a day that ended becomes a digest, written with the pet's own name", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    const dayEnded: BrainEvent = {
      type: "dayEnded",
      atMs: pet.simNowMs,
      reason: "sleep",
      digest: {
        day: 1,
        fromMs: pet.simNowMs - 3_600_000,
        toMs: pet.simNowMs,
        meals: 2,
        sleptSeconds: 0,
        activities: [],
        lowNeeds: [],
        emptyNeeds: [],
        visitors: { feed: 0, pet: 1, throwBall: 0 },
        highlights: [],
        favourite: null,
        newFavourite: false,
        metres: 0,
        places: [],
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
      },
    };
    store.save(pet, [dayEnded], NOW);
    const [digest] = store.recentDigests(pet.id, 5);
    expect(digest?.title).toBe("Pebble's Daily Digest");
    expect(digest?.text).toMatch(
      /^A (quiet|gentle|peaceful) day\. Visitors brought 1 pat\. Pebble ate twice and didn't sleep\.$/,
    );
    expect(digest?.facts.meals).toBe(2);
  });

  it("lists digests newest first", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    store.save(pet, [ended(1000, 1), ended(2000, 2)], NOW);
    expect(store.recentDigests(pet.id, 5).map((d) => d.facts.toMs)).toEqual([2000, 1000]);
  });

  it("never saves two digests for the same day of the pet's life", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    store.save(pet, [ended(1000, 2)], NOW);
    // Woken by an update and back to bed the same night: a second "day 2", not saved.
    store.save(pet, [ended(2000, 2, 1000)], NOW);
    expect(store.recentDigests(pet.id, 5).map((d) => d.facts.toMs)).toEqual([1000]);
  });
});

describe("keeping the database small", () => {
  it("clears events from more than a week ago each night, keeping the recent ones", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    const DAY_MS = 24 * 3_600_000;
    const pat = (atMs: number): BrainEvent => ({
      type: "interacted",
      atMs,
      kind: "pet",
      label: "got a pat",
    });
    store.save(pet, [pat(0), pat(5 * DAY_MS)], NOW);
    store.save(pet, [ended(10 * DAY_MS, 10, 9 * DAY_MS)], NOW);
    const kept = store.recentEvents(pet.id, 10).map((e) => e.atMs);
    expect(kept).toEqual([5 * DAY_MS, 10 * DAY_MS]);
    expect(10 * DAY_MS - 5 * DAY_MS).toBeLessThan(KEEP_EVENTS_MS);
  });
});

describe("granting wishes", () => {
  it("marks the wishes an update makes come true, once, and leaves the rest", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    store.countWish(
      pet.id,
      { shape: "there-should-be", words: ["a-castle", "place-the-deep-forest"] },
      NOW,
    );
    store.countWish(
      pet.id,
      { shape: "there-should-be", words: ["a-castle", "place-the-deep-forest"] },
      NOW,
    );
    store.countWish(pet.id, { shape: "should", words: ["build-a-snowman"] }, NOW);
    store.countWish(pet.id, { shape: "doesnt-like", words: ["here-the-rain"] }, NOW);
    expect(store.grantWishes(pet.id, pet.world, NOW)).toEqual([
      { about: "a castle in the deep forest", count: 2 },
    ]);
    // Already granted: not again.
    expect(store.grantWishes(pet.id, pet.world, NOW)).toEqual([]);
    const granted = store.topWishes(pet.id, 5).filter((w) => w.grantedAt !== null);
    expect(granted.map((w) => w.words)).toEqual([["a-castle", "place-the-deep-forest"]]);
  });

  it("keeps votes for another location and reopens grants from the old location-blind check", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Wubbo", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    const wish = { shape: "there-should-be", words: ["a-castle", "place-the-desert"] };
    store.countWish(pet.id, wish, NOW);
    store.countWish(pet.id, wish, NOW);
    store.countWish(pet.id, { shape: wish.shape, words: ["fish", "place-the-town"] }, NOW);
    expect(store.dropStandingWishes(pet.id, pet.world)).toBe(0);
    expect(store.grantWishes(pet.id, pet.world, NOW)).toEqual([]);
    const desert = pet.world.objects.find((o) => o.id === "station-desert");
    if (!desert) throw new Error("Missing desert station");
    const withCastle = {
      ...pet.world,
      objects: pet.world.objects.map((o) =>
        o.id === "castle" ? { ...o, position: desert.position } : o,
      ),
    };
    expect(store.grantWishes(pet.id, withCastle, NOW)).toEqual([
      { about: "a castle in the desert", count: 2 },
    ]);
    expect(store.grantWishes(pet.id, pet.world, NOW)).toEqual([]);
    expect(store.topWishes(pet.id, 1)[0]).toMatchObject({ ...wish, count: 2, grantedAt: null });
  });

  it("grants the wish for sandcastles once the world has them (world 16)", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    store.countWish(pet.id, { shape: "should", words: ["build-a-sandcastle"] }, NOW);
    store.countWish(pet.id, { shape: "should", words: ["build-a-sandcastle"] }, NOW);
    store.countWish(pet.id, { shape: "should", words: ["build-a-treehouse"] }, NOW);
    const before = {
      ...pet.world,
      freeActions: pet.world.freeActions.filter((a) => a.id !== "sandcastle"),
    };
    expect(store.grantWishes(pet.id, before, NOW)).toEqual([]);
    expect(store.grantWishes(pet.id, pet.world, NOW)).toEqual([
      { about: "build a sandcastle", count: 2 },
    ]);
    // A real wish, not one for something it could always do: it stays, granted.
    expect(store.dropStandingWishes(pet.id, pet.world)).toBe(0);
  });

  it("drops saved suggestions for things it could always do, keeping real wishes", () => {
    const store = freshStore();
    const pet = store.create(
      createNewPet({ name: "Pebble", personality: {}, seed: 1, nowMs: NOW }),
      NOW,
    );
    store.countWish(pet.id, { shape: "should", words: ["splash-in-puddles"] }, NOW);
    store.countWish(
      pet.id,
      { shape: "there-should-be", words: ["a-castle", "place-the-deep-forest"] },
      NOW,
    );
    store.countWish(pet.id, { shape: "should", words: ["build-a-snowman"] }, NOW);
    // Never granted, and gone at the next start.
    expect(store.grantWishes(pet.id, pet.world, NOW).map((w) => w.about)).toEqual([
      "a castle in the deep forest",
    ]);
    expect(store.dropStandingWishes(pet.id, pet.world)).toBe(1);
    // (Same count, same time: in no particular order.)
    expect(
      store
        .topWishes(pet.id, 5)
        .map((w) => w.words[0])
        .sort(),
    ).toEqual(["a-castle", "build-a-snowman"]);
  });
});

describe("one digest per day", () => {
  it("keeps the fuller one where an older save has two for the same day", () => {
    const entry = (day: number, fromMs: number, toMs: number): DigestEntry => {
      const event = ended(toMs, day, fromMs);
      if (event.type !== "dayEnded") throw new Error("a day's end");
      return { title: "Pebble's Daily Digest", text: "", facts: event.digest };
    };
    const whole = entry(2, 0, 20_000);
    const scrap = entry(2, 20_000, 22_000);
    const dayOne = entry(1, -5_000, 0);
    expect(onePerDay([scrap, whole, dayOne])).toEqual([whole, dayOne]);
  });
});

describe("createNewPet", () => {
  it("starts the pet's clock at the real time of day", () => {
    const pet = createNewPet({ name: "Pebble", personality: {}, seed: 7, nowMs: NOW });
    expect(pet.simNowMs).toBe((14 * 60 + 5) * 60_000);
    expect(pet.rngState).toBe(7);
  });
});
