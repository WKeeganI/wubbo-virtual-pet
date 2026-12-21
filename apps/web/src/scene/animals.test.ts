import { ANIMAL_KINDS, HOME, travel, type Roaming } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import {
  animalColour,
  animalReach,
  createAnimalGroup,
  followTrail,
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

  it("steps with how far it walks, never sliding: still when it stands still", () => {
    for (const name of names) {
      // The same distance walked, a moment apart: the same step.
      expect(herdPose(name, 0, "walking", 1, 0, 3.3)).toEqual(
        herdPose(name, 0, "walking", 9, 0, 3.3),
      );
      // Walking on, its step changes.
      const steps = [0.1, 0.2, 0.3, 0.4].map((stride) =>
        herdPose(name, 0, "walking", 1, 0, stride),
      );
      expect(new Set(steps.map((p) => JSON.stringify(p))).size, name).toBeGreaterThan(1);
    }
    // Standing at a stop, the cat doesn't trot on the spot.
    expect(herdPose("cat", 0, "stopped", 1, 0, 0).y).toBe(0);
    expect(herdPose("cat", 0, "stopped", 1, 0, 7.7).y).toBe(0);
  });
});

describe("a group following its trail", () => {
  // A 40 m square loop round home.
  const a = HOME;
  const b = travel(a, Math.PI / 2, 10);
  const c = travel(b, 0, 10);
  const d = travel(c, -Math.PI / 2, 10);
  const square: Roaming = { legs: [[a], [b], [c], [d]], speed: 1, pauseSeconds: 60 };

  it("walks the short way round towards where it should be, a step at a time", () => {
    expect(followTrail(square, 5, 9, 1, 80)).toEqual({ along: 6, moved: 1 });
    // From 2 m to 38 m: back past the start is shorter.
    const back = followTrail(square, 2, 38, 1, 80);
    expect(back.moved).toBe(-1);
  });

  it("stops where it should be, without overshooting", () => {
    const step = followTrail(square, 5, 5.4, 1, 80);
    expect(step.along).toBeCloseTo(5.4);
    expect(step.moved).toBeCloseTo(0.4);
  });

  it("is just put there when it's far off, as on a new page", () => {
    expect(followTrail(square, 0, 15, 1, 10)).toEqual({ along: 15, moved: 0 });
  });
});
