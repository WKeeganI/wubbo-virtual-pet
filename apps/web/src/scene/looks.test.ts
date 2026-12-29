import { createPet, createStarterWorld, FIRST_EVOLUTION, FORMS, NEWBORN_LOOKS } from "@wubbo/brain";
import { Box3, Mesh } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { previewNights } from "../sim/look-preview.ts";
import { appearance } from "./looks.ts";
import { createPetMesh } from "./pet-mesh.ts";

describe("Wubbo's model", () => {
  it("starts mint green and has a distinct mature coat for every path", () => {
    expect(appearance(NEWBORN_LOOKS).colour.getHexString()).toBe("7fd6c2");
    const colours = new Set<string>();
    for (const form of FORMS) {
      const nights = previewNights(form);
      const mature = nights[FIRST_EVOLUTION];
      if (!mature) throw new Error("Missing grown form");
      expect(nights[0]).toEqual(NEWBORN_LOOKS);
      expect(nights[5]?.features[0]?.kind).toBe(form);
      expect(nights[FIRST_EVOLUTION - 1]?.form).toBeNull();
      expect(mature.form).toBe(form);
      colours.add(appearance(mature).colour.getHexString());
    }
    expect(colours.size).toBe(FORMS.length);
  });

  it("lifts both feet with the body during a hop", () => {
    const pet = createPet({ name: "Wubbo" });
    const model = createPetMesh();
    const play = createStarterWorld().freeActions.find((a) => a.id === "play");
    if (!play) throw new Error("Missing ball");
    model.animate(
      {
        ...pet,
        activity: {
          kind: "performing",
          commitment: { objectId: null, action: play, path: [], target: pet.position },
          remainingSeconds: 1,
        },
      },
      Math.PI / 12,
      1,
    );
    const floor = new Box3();
    model.group.updateMatrixWorld(true);
    model.group.traverseVisible((part) => {
      if (part instanceof Mesh) floor.expandByObject(part);
    });
    expect(floor.min.y).toBeGreaterThan(0.3);
  });

  it("builds every form with finite geometry and reuses the parts across live updates", () => {
    const model = createPetMesh();
    const pet = createPet({ name: "Wubbo" });
    const count = () => {
      let n = 0;
      model.group.traverse(() => {
        n++;
      });
      return n;
    };
    const showAll = () => {
      for (const path of FORMS) {
        for (const looks of previewNights(path)) {
          model.animate({ ...pet, looks }, 1, 1 / 60);
        }
        const bounds = new Box3().setFromObject(model.group);
        expect(Number.isFinite(bounds.max.y)).toBe(true);
        expect(bounds.max.y).toBeGreaterThan(1);
      }
    };
    showAll();
    const parts = count();
    showAll();
    expect(count()).toBe(parts);
  });
});
