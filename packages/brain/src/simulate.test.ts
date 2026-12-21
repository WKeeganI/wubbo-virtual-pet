import { describe, expect, it } from "vitest";
import { ANIMAL_KINDS } from "./animals.ts";
import { DAY_MS, hourOfDay } from "./clock.ts";
import { summarizeActivities } from "./describe.ts";
import { EMPTY_MEMORY, favourite } from "./memory.ts";
import type { PetState } from "./pet.ts";
import { createRng } from "./rng.ts";
import { meetingPoint } from "./roaming.ts";
import { rankOptions } from "./scoring.ts";
import type { BrainEvent } from "./events.ts";
import { createPet } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { simulate } from "./simulate.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";
import { travel } from "./planet.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import { actionKey, activityOf } from "./world.ts";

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

// Simulating whole days takes a few seconds each, more on a slow CI machine than the
// default 5 s limit allows.
describe("a simulated day", { timeout: 30_000 }, () => {
  it.each(SEEDS)("looks believable (seed %i): eats, sleeps, and no need ever runs out", (seed) => {
    const { events } = runDay(seed);
    const meals = events.filter((e) => e.type === "finished" && e.actionId === "eat").length;
    expect(meals).toBeGreaterThanOrEqual(3);
    expect(secondsOf(events, ["sleep", "nap"])).toBeGreaterThanOrEqual(4 * 3600);
    expect(events.filter((e) => e.type === "needEmpty")).toEqual([]);
  });

  it.each(SEEDS)("does a bit of everything (seed %i)", (seed) => {
    const done = new Set(summarizeActivities(runDay(seed).events).map((a) => a.label));
    const didAnyOf = (labels: readonly string[]) => labels.some((label) => done.has(label));
    // Out in the wild: something to eat, a wash (in its own tub or the wild), company and a
    // night's camp, wherever it is.
    expect(didAnyOf(["eating berries", "eating cactus fruit"])).toBe(true);
    expect(
      didAnyOf([
        "having a bath in its tub",
        "splashing in a spring",
        "soaking in a hot spring",
        "splashing in an oasis",
        "swimming in the lake",
      ]),
    ).toBe(true);
    // Company: the birds, or an animal it met along the way.
    expect(
      didAnyOf([
        "chatting with the birds in a tree",
        ...ANIMAL_KINDS.filter((k) => (k.action.effects.social ?? 0) > 0).map(
          (k) => k.action.label,
        ),
      ]),
    ).toBe(true);
    expect(done).toContain("camping out for the night");
    // And something for fun.
    expect(
      didAnyOf([
        "setting off to explore",
        "playing with the ball",
        "having a look around a cottage",
        "fishing at the lake",
        "rowing about on the lake",
      ]),
    ).toBe(true);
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

describe("hiding in the long grass", { timeout: 30_000 }, () => {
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

// A week takes a second or two here, several on a slow CI machine.
describe("a simulated week", { timeout: 60_000 }, () => {
  const WEEK = 7 * DAY;

  /**
   * A mildly playful newborn's week from 07:00 (the example config's pet), and its favourite
   * thing at the end, if any. Mild, not average: with so much to do, a pet with no leanings at
   * all spreads its fun thin and may not settle on a favourite in a week. Each seed's week is
   * simulated once and shared between the tests below (a week takes about a second).
   */
  const MILD = { playful: 0.5, lazy: -0.2 };
  const weeks = new Map<number, { state: PetState; top: ReturnType<typeof favourite> }>();
  const weekOf = (seed: number) => {
    const known = weeks.get(seed);
    if (known) return known;
    const { state } = simulate({
      pet: createPet({ name: "Testy", personality: MILD }),
      world,
      seed,
      durationSeconds: WEEK,
      startMs: 7 * 3600 * 1000,
    });
    const week = { state, top: favourite(state.memory, DEFAULT_TUNING) };
    weeks.set(seed, week);
    return week;
  };

  // A minute is plenty: five simulated weeks, each about a second.
  it("a mildly playful pet develops a favourite thing within a week", { timeout: 60_000 }, () => {
    for (const seed of SEEDS) expect(weekOf(seed).top, `seed ${seed.toString()}`).not.toBeNull();
  });

  it.each(SEEDS)(
    "a favourite thing draws the pet more than it would a newborn (seed %i)",
    (seed) => {
      const { state, top } = weekOf(seed);
      // The same ordinary needs, place and moment, with and without the week's memories. (Not
      // the week's final needs: a need that happens to be full mutes a learned like.)
      const noon = 7 * 24 * 3_600_000 + 12 * 3_600_000;
      // Likes are kept by activity: the best-liked one is the favourite, or nearly.
      const liked = top ?? state.memory.likes[0];
      if (!liked) throw new Error("a week without liking anything");
      const scoresOf = (pet: PetState) =>
        rankOptions(pet, world, { ...DEFAULT_TUNING, jitter: 0 }, createRng(1), noon)
          .filter(
            (o) =>
              activityOf(actionKey(o.commitment.objectId, o.commitment.action.id)) === liked.key,
          )
          .map((o) => o.score);
      // Somewhere it's on offer: where the week ended, at home, or by the lake near town (a
      // swim or a row is only weighed with a lake in reach).
      const lake = world.waters[0];
      // Or where the animals it loves are, at noon.
      const animals = world.objects
        .filter((o) => o.roams && o.actions.some((a) => a.id === liked.key))
        .map((o) => meetingPoint(o, noon));
      const places = [
        state.position,
        HOME,
        ...(lake ? [travel(lake.at, 1, lake.radius + 3)] : []),
        ...animals,
      ];
      const position = places.find((p) => scoresOf({ ...state, position: p }).length > 0);
      if (!position) throw new Error(`nowhere offers ${liked.key}`);
      const settled: PetState = {
        ...state,
        position,
        needs: { hunger: 60, energy: 80, fun: 50, social: 60, hygiene: 60 },
      };
      const scoreOf = (pet: PetState) => Math.max(...scoresOf(pet));
      const newborn = { ...settled, memory: EMPTY_MEMORY };
      expect(scoreOf(settled)).toBeGreaterThan(scoreOf(newborn));
    },
  );

  it.each(SEEDS)(
    "the pet sleeps once a night, from around midnight until six (seed %i)",
    (seed) => {
      const { events } = simulate({
        pet: createPet({ name: "Testy" }),
        world,
        seed,
        durationSeconds: WEEK,
        startMs: 7 * 3600 * 1000,
      });
      const started = events.flatMap((e) => (e.type === "started" ? [e] : []));
      const isSleep = (id: string) => DEFAULT_TUNING.sleepActionIds.includes(id);
      // Camping out, in a cottage or under its umbrella on a wet night.
      const bedtimes = started.filter((e) => isSleep(e.actionId)).map((e) => hourOfDay(e.atMs));
      expect(bedtimes).toHaveLength(7);
      for (const hour of bedtimes)
        expect(hour >= 23 || hour < 1, `to bed at ${hour.toFixed(2)}`).toBe(true);
      // Up at six: the first thing it does after each night.
      const wakings = started.flatMap((e, i) => {
        const before = started[i - 1];
        return before && isSleep(before.actionId) && !isSleep(e.actionId)
          ? [hourOfDay(e.atMs)]
          : [];
      });
      expect(wakings).toHaveLength(7);
      for (const hour of wakings) {
        expect(hour).toBeGreaterThanOrEqual(6);
        expect(hour).toBeLessThan(6.25);
      }
    },
  );

  it.each(SEEDS)(
    "a playful pet that loves hide and seek isn't hidden in the grass for much of its week (seed %i)",
    (seed) => {
      const { events } = simulate({
        pet: createPet({ name: "Testy", personality: MILD }),
        world,
        seed,
        durationSeconds: WEEK,
        startMs: 7 * 3600 * 1000,
      });
      // Visitors come to see it doing things: hidden at most a sixth of its waking hours,
      // about as long as it spends on any other game it loves. (It was over a third.)
      const awake = WEEK - secondsOf(events, DEFAULT_TUNING.sleepActionIds);
      expect(secondsOf(events, ["hide"]) / awake).toBeLessThan(1 / 6);
    },
  );

  it.each(SEEDS)("it naps no more than twice a day, and is up and about (seed %i)", (seed) => {
    const { events } = simulate({
      pet: createPet({ name: "Testy", personality: MILD }),
      world,
      seed,
      durationSeconds: WEEK,
      startMs: 7 * 3600 * 1000,
    });
    const naps = events.filter(
      (e) => e.type === "started" && DEFAULT_TUNING.napActionIds.includes(e.actionId),
    );
    const perDay = new Map<number, number>();
    for (const nap of naps) {
      const day = Math.floor(nap.atMs / DAY_MS);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
    for (const [day, count] of perDay)
      expect(count, `day ${day.toString()}`).toBeLessThanOrEqual(2);
  });

  it("a pet's personality decides what becomes its favourite", { timeout: 60_000 }, () => {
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
    // Favourites are activities, wherever they're done.
    // Playing with its own ball (wherever it is), or a game by the lakes.
    expect(["play", "fish", "swim", "row", "sandcastle"]).toContain(favouriteOf({ playful: 1 }));
    // Company: the birds, a cat, a fox or the penguins.
    expect(["chat", "pet-a-cat", "befriend-a-fox", "look-for-penguins"]).toContain(
      favouriteOf({ sociable: 1 }),
    );
    // Curiosity is about exploring: setting off somewhere new, looking round, wandering.
    expect(["journey", "explore", "wander"]).toContain(favouriteOf({ curious: 1 }));
    expect(favouriteOf({ tidy: 1 })).toBe("bathe");
    expect(favouriteOf({ foodie: 1 })).toBe("eat");
  });
});

describe("a simulated few days, for the Daily Digest", { timeout: 60_000 }, () => {
  const { events, state } = simulate({
    pet: createPet({ name: "Testy" }),
    world,
    seed: 42,
    durationSeconds: 3 * DAY,
    startMs: 7 * 3600 * 1000,
  });
  const digests = events.flatMap((e) => (e.type === "dayEnded" ? [e.digest] : []));

  it("knows how far it walked each day, and keeps a lifetime total", () => {
    for (const digest of digests) expect(digest.metres).toBeGreaterThan(100);
    const walked = digests.reduce((sum, d) => sum + d.metres, 0);
    expect(Math.abs(state.lifetime.metres - walked)).toBeLessThan(digests.length);
  });

  it("follows it from biome to biome, and notes the places it saw for the first time", () => {
    const arrivals = events.filter((e) => e.type === "arrived");
    expect(arrivals.length).toBeGreaterThan(3);
    expect(digests.some((d) => d.places.length > 0)).toBe(true);
    expect(digests.flatMap((d) => d.firsts).length).toBeGreaterThan(0);
  });
});
