import { describe, expect, it } from "vitest";
import { previewPoses } from "../sim/look-preview.ts";
import { emoteAt } from "./emotes.ts";
import { expressionAt } from "./expressions.ts";
import { createPetMesh } from "./pet-mesh.ts";
import { REACTION_SECONDS } from "./reactions.ts";

describe("thought bubbles", () => {
  it("times the apple, moon and sparkles to an occasional rumble, yawn and skip", () => {
    expect(emoteAt("hungry", 1.1)?.icon).toBe("apple");
    expect(emoteAt("hungry", 6.1)).toBeNull();
    expect(emoteAt("hungry", 16.1)?.icon).toBe("apple");
    expect(expressionAt("tired", 1.8).yawn).toBe(1);
    expect(emoteAt("tired", 1.8)?.icon).toBe("moon");
    expect(expressionAt("happy", 1.25).skip).toBe(1);
    expect(emoteAt("happy", 1.25)?.icon).toBe("sparkles");
    expect(emoteAt("calm", 1)).toBeNull();
  });

  it("pops up, rises and fades completely before repeating", () => {
    expect(emoteAt("curious", 0)).toBeNull();
    expect(emoteAt("curious", 0.4)?.opacity).toBeLessThan(1);
    expect(emoteAt("curious", 1)).toMatchObject({ icon: "question", opacity: 1 });
    expect(emoteAt("curious", 1.95)?.height).toBeGreaterThan(1.45);
    expect(emoteAt("curious", 1.95)?.opacity).toBeLessThan(0.2);
    expect(emoteAt("curious", 2)).toBeNull();
  });

  it("uses the discovery or throw clock even in the middle of a quiet spell", () => {
    expect(emoteAt("surprised", 55, "discover", 0.3)?.icon).toBe("surprise");
    expect(emoteAt("surprised", 55, "discover", REACTION_SECONDS.discover)).toBeNull();
    expect(emoteAt("happy", 10, "throw", 0.4)?.icon).toBe("sparkles");
    expect(emoteAt("happy", 10, "throw", REACTION_SECONDS.throw)).toBeNull();
  });

  it("leaves the snack, pat hearts and sleep letters alone", () => {
    expect(emoteAt("curious", 1, "feed", 0.4)).toBeNull();
    expect(emoteAt("happy", 1, "feed", 1.7)).toBeNull();
    expect(emoteAt("content", 1, "pat", 0.6)).toBeNull();
    expect(emoteAt("sleeping", 1, "discover", 0.3)).toBeNull();
  });

  it("lifts the thought with the pet during a discovery hop", () => {
    const model = createPetMesh();
    const pet = previewPoses("Wubbo").find((p) => p.label === "Surprised");
    if (!pet) throw new Error("Missing discovery preview");
    model.react("discover", 10);
    model.animate(pet.state, 10.23, 1);
    const thought = model.group.getObjectByName("thought");
    expect(thought?.position.y).toBeGreaterThan(1.6);
    model.animate(pet.state, 10.8, 1);
    expect(thought?.position.y).toBeLessThan(1.45);
  });

  it("reuses one bubble and clears it when walking, rowing or going to sleep", () => {
    const model = createPetMesh();
    const samples = previewPoses("Wubbo");
    const thought = model.group.getObjectByName("thought");
    for (const label of ["Hungry", "Walk", "Curious", "Row", "Happy", "Sleeping"]) {
      const sample = samples.find((s) => s.label === label);
      if (!sample) throw new Error("Missing preview " + label);
      model.animate(sample.state, 1, 0.1);
      expect(thought?.visible).toBe(["Hungry", "Curious", "Happy"].includes(label));
      expect(model.group.getObjectByName("thought")).toBe(thought);
    }
  });
});
