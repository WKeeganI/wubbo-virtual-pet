import { describe, expect, it } from "vitest";
import { ANIMAL_KINDS, ANIMALS_ADDED_IN } from "./animals.ts";
import { describeEvent, explainDecision } from "./describe.ts";
import { canDo } from "./hear.ts";
import { isWalkable, lineIsClear } from "./paths.ts";
import { createPet } from "./pet.ts";
import { between, distance, travel } from "./planet.ts";
import { createRng } from "./rng.ts";
import { meetingPoint, stopsOf, whereAt } from "./roaming.ts";
import { decide, listOptions, rankOptions, sightingFor } from "./scoring.ts";
import { createStarterWorld, STARTER_BIOMES, STARTER_WORLD_VERSION } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import { WORDS } from "./words.ts";

const world = createStarterWorld();
const animals = world.objects.filter((o) => o.roams);
const NOON = 12 * 3_600_000;
const noJitter = { ...DEFAULT_TUNING, jitter: 0 };

describe("the animals roaming the planet", () => {
  it("has every kind, as many groups as it should, added in world 19", () => {
    expect(STARTER_WORLD_VERSION).toBeGreaterThanOrEqual(ANIMALS_ADDED_IN);
    for (const kind of ANIMAL_KINDS) {
      expect(
        animals.filter((a) => a.name === kind.name),
        kind.name,
      ).toHaveLength(kind.groups);
    }
    expect(animals.every((a) => a.addedIn === ANIMALS_ADDED_IN)).toBe(true);
  });

  it("keeps each kind in its own biome, all the way round its loop", () => {
    for (const animal of animals) {
      const biome = ANIMAL_KINDS.find((k) => k.name === animal.name)?.biome;
      const points = animal.roams?.legs.flat() ?? [];
      points.forEach((p, i) => {
        const next = points[(i + 1) % points.length] ?? p;
        for (const f of [0, 0.25, 0.5, 0.75]) {
          expect(STARTER_BIOMES.at(between(p, next, f)), animal.id).toBe(biome);
        }
      });
    }
  });

  it("walks round trees and rocks, never through them", () => {
    for (const animal of animals) {
      const points = animal.roams?.legs.flat() ?? [];
      points.forEach((p, i) => {
        expect(lineIsClear(world, p, points[(i + 1) % points.length] ?? p), animal.id).toBe(true);
      });
    }
  });

  it("stops where the pet can stand to meet it, out of the long grass", () => {
    for (const animal of animals) {
      for (const stop of stopsOf(animal.roams ?? { legs: [], speed: 1, pauseSeconds: 0 })) {
        expect(isWalkable(world, stop), animal.id).toBe(true);
        expect(world.meadows.some((m) => distance(m.at, stop) < m.radius)).toBe(false);
      }
    }
  });

  it("means the same as the words visitors use for it, so suggestions and wishes work", () => {
    for (const kind of ANIMAL_KINDS) {
      const word = WORDS.find((w) => w.id === kind.action.id);
      expect(word, kind.action.id).toBeDefined();
      if (word) expect(canDo(word, world)).toBe(true);
    }
    for (const id of ["cats", "rabbits", "deer", "crabs", "lizards", "penguins", "foxes"]) {
      const word = WORDS.find((w) => w.id === id);
      expect(word && canDo(word, world), id).toBe(true);
    }
  });
});

describe("meeting the animals", () => {
  const rabbits = animals.find((a) => a.name === "rabbits");
  if (!rabbits?.roams) throw new Error("no rabbits");
  const roams = rabbits.roams;
  /** A pet a few metres from where the rabbits are at noon. */
  const nearby = () => {
    const { position } = whereAt(roams, NOON);
    const spot = [2, 4, 6, 8]
      .flatMap((m) => [0, 1, 2, 3, 4, 5].map((h) => travel(position, h, m)))
      .find((p) => isWalkable(world, p));
    if (!spot) throw new Error("nowhere to stand by the rabbits");
    return createPet({ name: "Testy", position: spot, personality: { playful: 1 } });
  };

  it("goes to meet them at a stop near where they are", () => {
    const option = listOptions(nearby(), world, createRng(1), NOON).find(
      (o) => o.objectId === rabbits.id,
    );
    expect(option?.target).toEqual(meetingPoint(rabbits, NOON));
  });

  it("is drawn over by animals it spots nearby, and says so", () => {
    const pet = nearby();
    const option = rankOptions(pet, world, noJitter, createRng(1), NOON).find(
      (o) => o.commitment.objectId === rabbits.id,
    );
    if (!option) throw new Error("no rabbits option");
    expect(sightingFor(pet, world, option.commitment, NOON, DEFAULT_TUNING)).toBeGreaterThan(0);
    const { decision } = decide(pet, world, noJitter, createRng(1), NOON);
    if (decision.objectId === rabbits.id) {
      expect(explainDecision(decision)).toContain("spotted them nearby");
    }
  });

  it("isn't drawn by animals far away", () => {
    const far = createPet({
      name: "Testy",
      position: travel(whereAt(roams, NOON).position, 1, 80),
    });
    const offered = listOptions(far, world, createRng(1), NOON).map((o) => o.objectId);
    expect(offered).not.toContain(rabbits.id);
  });

  it("never treks across the planet to an animal for company: that's what the birds are for", () => {
    const penguins = animals.filter((a) => a.name === "penguins");
    const lonelyInTown = createPet({
      name: "Testy",
      needs: { hunger: 80, energy: 80, fun: 80, social: 10, hygiene: 80 },
    });
    const offered = listOptions(lonelyInTown, world, createRng(1), NOON).map((o) => o.objectId);
    expect(penguins.some((p) => offered.includes(p.id))).toBe(false);
  });

  it("says what it spotted after the update, by name", () => {
    const event = { type: "noticed" as const, atMs: NOON, things: ["the deer", "the fox"] };
    expect(describeEvent(event, "Pebble")).toBe(
      "Pebble spotted something new: the deer and the fox!",
    );
  });
});
