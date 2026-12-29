import {
  createPet,
  createStarterWorld,
  createRng,
  INTERACTIONS,
  listOptions,
  newDay,
  tick,
  type PetState,
} from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import {
  INTERACTION_KINDS,
  interactionRequestSchema,
  snapshotSchema,
  streamMessageSchemas,
} from "./api.ts";
import { petStateSchema, worldSchema } from "./brain-schemas.ts";

/** The pet once a simulated minute for a day, so it's caught idle, moving and performing. */
function statesFromADay(): PetState[] {
  const world = createStarterWorld();
  const rng = createRng(42);
  // A new pet is idle; after any tick it has already decided, so it's moving or performing.
  let pet = createPet({ name: "Pebble", needs: { hunger: 30, energy: 40 } });
  const states: PetState[] = [pet];
  for (let minute = 0; minute < 24 * 60; minute++) {
    pet = tick(pet, { world, dtSeconds: 60, nowMs: minute * 60_000, rng }).state;
    states.push(pet);
  }
  return states;
}

/** A copy of an object without some of its keys, like an older save that lacked them. */
function without(value: object, ...keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

/** A round trip through JSON, which is what the wire and the database actually carry. */
const viaJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("brain schemas", () => {
  it("opens old saves as the original blob and validates every new feature", () => {
    const pet = createPet({ name: "Wubbo" });
    const saved = { ...without(pet, "looks"), today: without(pet.today, "biomeSeconds") };
    expect(petStateSchema.parse(saved)).toEqual(pet);
    const feature = { kind: "sun", stage: 2 };
    const evolved = {
      ...pet,
      looks: { ...pet.looks, form: "sun", growth: { sun: 8 }, features: [feature] },
    };
    expect(petStateSchema.parse(viaJson(evolved))).toEqual(evolved);
    const old = { ...evolved, looks: without(evolved.looks, "recentHabits") };
    expect(petStateSchema.parse(old)).toEqual(evolved);
    for (const invalid of [
      { recentHabits: ["unknown"] },
      { recentHabits: Array<string>(11).fill("tide") },
      { form: null, recentHabits: ["sun"] },
      { growth: { sun: 99 } },
      { form: "unknown" },
      { features: [feature, feature] },
      { pastFeatures: ["sun"] },
      { pastFeatures: ["bloom", "bloom"] },
    ]) {
      expect(
        petStateSchema.safeParse({ ...pet, looks: { ...evolved.looks, ...invalid } }).success,
      ).toBe(false);
    }
  });

  it("accept every pet state from a simulated day, after a trip through JSON", () => {
    const states = statesFromADay();
    expect(new Set(states.map((s) => s.activity.kind))).toEqual(
      new Set(["idle", "moving", "performing"]),
    );
    for (const state of states) {
      expect(petStateSchema.parse(viaJson(state))).toEqual(state);
    }
  });

  it("accept a pet building a sandcastle, a free action added by an update", () => {
    const world = createStarterWorld();
    const pet = createPet({ name: "Pebble" });
    const option = listOptions(pet, world, createRng(1)).find((o) => o.action.id === "sandcastle");
    if (!option) throw new Error("no sandcastle option");
    const building: PetState = {
      ...pet,
      position: option.target,
      activity: { kind: "performing", commitment: option, remainingSeconds: 600 },
    };
    expect(petStateSchema.parse(viaJson(building))).toEqual(building);
  });

  it("accept the starter world", () => {
    const world = createStarterWorld();
    expect(worldSchema.parse(viaJson(world))).toEqual(world);
  });

  it("reject a world from before it was round (the server turns those round first)", () => {
    const flat = {
      version: 3,
      halfSize: 24,
      objects: [],
      freeActions: [],
      obstacles: [],
      meadows: [],
      waters: [],
    };
    expect(worldSchema.safeParse(flat).success).toBe(false);
  });

  it("load a pet saved before M4, filling in the fields it didn't have yet", () => {
    const current = createPet({ name: "Pebble" });
    const decided = tick(current, {
      world: createStarterWorld(),
      dtSeconds: 1,
      nowMs: 0,
      rng: createRng(1),
    }).state;
    const { lastDecision } = decided;
    if (!lastDecision) throw new Error("the pet should have decided something");
    // What M3 saved: no boredom history, memory or day, and a shorter score breakdown.
    const saved = {
      ...without(decided, "recent", "memory", "today"),
      lastDecision: {
        ...without(lastDecision, "boredOf"),
        breakdown: without(lastDecision.breakdown, "enjoyment", "boredom"),
      },
    };

    const loaded = petStateSchema.parse(viaJson(saved));
    expect(loaded.recent).toEqual([]);
    expect(loaded.memory).toEqual({ shortTerm: [], longTerm: [], likes: [] });
    expect(loaded.today).toEqual(newDay(null));
    expect(loaded.lastDecision?.breakdown.enjoyment).toBe(0);
  });

  it("load a pet saved before it remembered its travels or its last digest's day", () => {
    const current = createPet({ name: "Pebble" });
    const saved = { ...without(current, "travels"), today: without(current.today, "previousDay") };
    const loaded = petStateSchema.parse(viaJson(saved));
    expect(loaded.travels).toEqual({ biome: null, arrivedMs: 0, lastSeen: {} });
    expect(loaded.today.previousDay).toBe(0);
  });

  it("reject a pet with a field the brain doesn't have", () => {
    const state = { ...createPet({ name: "Pebble" }), favouriteColour: "teal" };
    expect(petStateSchema.safeParse(state).success).toBe(false);
  });

  it("reject a pet with a missing need", () => {
    const pet = createPet({ name: "Pebble" });
    const needs: Record<string, number> = { ...pet.needs };
    delete needs.hygiene;
    expect(petStateSchema.safeParse({ ...pet, needs }).success).toBe(false);
  });

  it("reject an activity of a kind the brain doesn't know", () => {
    const pet = { ...createPet({ name: "Pebble" }), activity: { kind: "flying" } };
    expect(petStateSchema.safeParse(pet).success).toBe(false);
  });
});

describe("API messages", () => {
  it("a snapshot round-trips through JSON", () => {
    const snapshot = {
      pet: createPet({ name: "Pebble" }),
      world: createStarterWorld(),
      nowMs: 3_600_000,
      log: [{ atMs: 3_500_000, text: "Pebble got a pat" }],
    };
    expect(snapshotSchema.parse(viaJson(snapshot))).toEqual(snapshot);
    expect(streamMessageSchemas.snapshot.parse(viaJson(snapshot))).toEqual(snapshot);
  });

  it("the interaction kinds cover everything the brain lets a visitor do", () => {
    expect([...INTERACTION_KINDS].sort()).toEqual(Object.keys(INTERACTIONS).sort());
  });

  it("an interaction request must name a known kind", () => {
    expect(interactionRequestSchema.safeParse({ kind: "feed" }).success).toBe(true);
    expect(interactionRequestSchema.safeParse({ kind: "tickle" }).success).toBe(false);
    expect(interactionRequestSchema.safeParse({}).success).toBe(false);
  });
});
