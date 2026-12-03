import {
  createPet,
  createStarterWorld,
  createRng,
  INTERACTIONS,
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

/** A round trip through JSON, which is what the wire and the database actually carry. */
const viaJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("brain schemas", () => {
  it("accept every pet state from a simulated day, after a trip through JSON", () => {
    const states = statesFromADay();
    expect(new Set(states.map((s) => s.activity.kind))).toEqual(
      new Set(["idle", "moving", "performing"]),
    );
    for (const state of states) {
      expect(petStateSchema.parse(viaJson(state))).toEqual(state);
    }
  });

  it("accept the starter world", () => {
    const world = createStarterWorld();
    expect(worldSchema.parse(viaJson(world))).toEqual(world);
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
