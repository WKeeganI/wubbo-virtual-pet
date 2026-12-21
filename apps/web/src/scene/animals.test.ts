import { ANIMAL_KINDS } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import {
  animalColour,
  animalReach,
  createAnimalGroup,
  hasAnimalArt,
  herdPose,
  PET_ROOM,
  type HerdMode,
} from "./animals.ts";

const names = ANIMAL_KINDS.map((k) => k.name);
const MODES: readonly HerdMode[] = ["walking", "stopped", "meeting"];

describe("the animals in 3D", () => {
  it("has a model for every kind of animal that roams the planet", () => {
    for (const name of names) {
      expect(hasAnimalArt(name), name).toBe(true);
      expect(createAnimalGroup(name).children.length, name).toBeGreaterThan(0);
    }
  });

  it("gives every kind a colour of its own for the corner map", () => {
    const colours = names.map(animalColour);
    expect(new Set(colours).size).toBe(names.length);
    expect(colours).not.toContain("#ffffff");
  });

  it("draws each animal as one mesh: one draw each", () => {
    for (const name of names) {
      for (const animal of createAnimalGroup(name).children) {
        expect(animal.name).toBe("animal");
        expect(animal.children).toHaveLength(0);
      }
    }
  });

  it("poses the same animal the same way at the same moment, for every visitor", () => {
    for (const name of names) {
      for (const mode of MODES) {
        expect(herdPose(name, 1, mode, 12.5, 0.8)).toEqual(herdPose(name, 1, mode, 12.5, 0.8));
      }
    }
  });

  it("keeps a group together, a few metres at most from its leader", () => {
    for (const name of names) {
      for (const mode of MODES) {
        for (let i = 0; i < 4; i++) {
          for (let t = 0; t < 20; t += 1.3) {
            const pose = herdPose(name, i, mode, t, 0.8);
            expect(Math.hypot(pose.x, pose.z), `${name} ${mode}`).toBeLessThan(3);
            expect(pose.y).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });

  it("follows its leader along the trail: walking, the others are behind", () => {
    for (const name of ["rabbits", "deer", "penguins"]) {
      for (let i = 1; i < 3; i++) expect(herdPose(name, i, "walking", 3, 0).z).toBeLessThan(0);
    }
  });

  it("runs rings round the pet when it comes to chase the rabbits", () => {
    const petAhead = 0.8;
    for (let t = 0; t < 10; t += 0.7) {
      const rabbit = herdPose("rabbits", 0, "meeting", t, petAhead);
      expect(Math.hypot(rabbit.x, rabbit.z - petAhead)).toBeCloseTo(1.1, 5);
    }
  });

  it("gathers round the pet when it comes to see them, never inside it", () => {
    // However close to where they met it the pet stopped.
    for (const petAhead of [0, 0.5, 0.8, 1.3, 2]) {
      for (const name of names) {
        for (let i = 0; i < 4; i++) {
          for (let t = 0; t < 10; t += 0.9) {
            const pose = herdPose(name, i, "meeting", t, petAhead);
            const clear = Math.hypot(pose.x, pose.z - petAhead);
            expect(
              clear,
              `${name} ${i.toString()} at ${petAhead.toString()}`,
            ).toBeGreaterThanOrEqual(PET_ROOM + animalReach(name) - 1e-9);
          }
        }
      }
    }
  });
});
