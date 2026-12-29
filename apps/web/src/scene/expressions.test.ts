import { createPet, createStarterWorld, FORMS, newDay, type PetState } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { previewPoses, previewNights } from "../sim/look-preview.ts";
import { discovered, expressionAt, moodOf, sleepLetter } from "./expressions.ts";
import { createPetMesh } from "./pet-mesh.ts";

const pet = createPet({ name: "Wubbo" });
const world = createStarterWorld();
function doing(id: string): PetState {
  const action = world.freeActions.find((a) => a.id === id);
  if (!action) throw new Error("Missing action " + id);
  return {
    ...pet,
    activity: {
      kind: "performing",
      remainingSeconds: 10,
      commitment: { action, objectId: null, path: [], target: pet.position },
    },
  };
}

describe("reading the pet's expression", () => {
  it("shows the more urgent need, even during a game, until the pet eats", () => {
    const needs = { ...pet.needs, hunger: 10, energy: 18 };
    expect(moodOf({ ...doing("play"), needs })).toBe("hungry");
    expect(moodOf({ ...pet, needs: { ...needs, energy: 4 } })).toBe("tired");
    expect(moodOf({ ...doing("eat"), needs })).toBe("eating");
    expect(moodOf(doing("play"))).toBe("happy");
    expect(moodOf({ ...pet, needs: { ...pet.needs, fun: 40 } })).toBe("calm");
  });

  it("keeps sleeping at night but responds to a pat before a nap ends on screen", () => {
    expect(moodOf(doing("nap"))).toBe("sleeping");
    expect(moodOf(doing("nap"), "pat")).toBe("content");
    expect(moodOf(doing("sleep"), "pat")).toBe("sleeping");
    expect(moodOf(doing("nap"), "discover")).toBe("sleeping");
  });

  it("watches the snack fall, chews, then smiles", () => {
    expect([0.2, 1, 1.6].map((t) => moodOf(pet, "feed", t))).toEqual([
      "curious",
      "eating",
      "happy",
    ]);
  });

  it("only reacts to new discoveries after joining, even across a night", () => {
    const seen = { ...newDay(11), spotted: ["the castle"] };
    expect(discovered(undefined, seen)).toBe(false);
    expect(discovered(seen, { ...seen })).toBe(false);
    expect(discovered(newDay(11), seen)).toBe(true);
    expect(discovered(seen, { ...seen, firsts: ["forest"] })).toBe(true);
    expect(discovered(seen, newDay(22))).toBe(false);
    expect(discovered(seen, { ...newDay(22), spotted: ["a train"] })).toBe(true);
  });

  it("blinks briefly, shuts both eyes to yawn and looks around when curious", () => {
    expect(expressionAt("calm", 2.7).blink).toBe(1);
    expect(expressionAt("calm", 2.9).blink).toBe(0);
    expect(expressionAt("surprised", 2.7).blink).toBe(0);
    expect(expressionAt("tired", 1.8)).toMatchObject({ blink: 1, mouthOpen: 1, yawn: 1 });
    expect(expressionAt("hungry", 1.1).smile).toBeLessThan(0);
    expect(expressionAt("curious", 1).glance).toBeGreaterThan(0);
    expect(expressionAt("curious", 3).glance).toBeLessThan(0);
  });

  it("lets each sleep letter fade before the next cycle", () => {
    expect(sleepLetter(0, 0).opacity).toBe(0);
    expect(sleepLetter(0, 3.29).opacity).toBeLessThan(0.05);
    expect(sleepLetter(0, 1).y).toBeGreaterThan(sleepLetter(0, 0).y);
    expect(sleepLetter(1, 0).opacity).toBe(1);
  });

  it("previews movement and expressions with the same mood rules and model on every form", () => {
    const samples = previewPoses(pet.name);
    expect(samples.map((s) => moodOf(s.state, s.reaction ?? undefined, 0.8))).toEqual([
      "curious",
      "curious",
      "happy",
      "curious",
      "hungry",
      "tired",
      "sleeping",
      "content",
      "eating",
      "surprised",
    ]);
    const model = createPetMesh();
    for (const form of FORMS) {
      const looks = previewNights(form).at(-1);
      if (!looks) throw new Error("Missing form");
      for (const { state, reaction } of samples) {
        model.react(reaction, 0);
        model.animate({ ...state, looks }, 0.8, 1);
        model.group.updateMatrixWorld(true);
        model.group.traverseVisible((part) => {
          expect(part.matrixWorld.elements.every(Number.isFinite)).toBe(true);
          expect(part.matrixWorld.determinant()).not.toBe(0);
        });
      }
    }
  });
});
