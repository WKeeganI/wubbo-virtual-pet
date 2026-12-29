import {
  COLLISIONS,
  COLLISION_WINS,
  createPet,
  createStarterWorld,
  FIRST_EVOLUTION,
  FORMS,
  NEWBORN_LOOKS,
} from "@wubbo/brain";
import { Box3, Group, Mesh } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { previewNights } from "../sim/look-preview.ts";
import { coatMaterial } from "./coat.ts";
import { appearance, createLooks } from "./looks.ts";
import { createPetMesh } from "./pet-mesh.ts";

describe("Wubbo's model", () => {
  it("uses the big Waterlily fins in place of the small pair until the mix fades", () => {
    const body = new Group();
    const dress = createLooks(body, coatMaterial());
    const mixed = previewNights("bloom", "tide").at(-1);
    if (!mixed) throw new Error("Missing Waterlily");
    const original = { ...mixed, recentHabits: [] };
    const visible = () => {
      const parts: string[] = [];
      body.traverseVisible((part) => {
        if (part instanceof Mesh) parts.push(part.uuid);
      });
      return parts;
    };
    dress(original);
    const before = visible();
    dress(mixed);
    const during = visible();
    expect(during.length).toBe(before.length - 1);
    dress(original);
    expect(visible()).toEqual(before);
  });

  it("earns all fifteen hybrids in either order and keeps the original coat recognisable", () => {
    const model = createPetMesh();
    const pet = createPet({ name: "Wubbo" });
    const pairs = new Set<string>();
    for (const first of FORMS) {
      for (const second of FORMS) {
        if (first === second) continue;
        const nights = previewNights(first, second);
        expect(nights).toHaveLength(FIRST_EVOLUTION + COLLISION_WINS + 1);
        const almost = nights.at(-2);
        const mixed = nights.at(-1);
        const reverse = previewNights(second, first).at(-1);
        if (!mixed || !almost || !reverse) throw new Error("Missing preview nights");
        expect(appearance(almost).collision).toBeNull();
        const { collision, colour } = appearance(mixed);
        if (!collision) throw new Error("Missing mix " + first + " + " + second);
        expect(mixed.form).toBe(first);
        expect(collision.pair).toContain(first);
        expect(collision.pair).toContain(second);
        expect(appearance(reverse).collision).toBe(collision);
        expect(appearance(reverse).colour.getHex()).not.toBe(colour.getHex());
        pairs.add(collision.name);
        model.animate({ ...pet, looks: mixed }, 0.8, 1);
        model.group.updateMatrixWorld(true);
        const box = new Box3();
        model.group.traverseVisible((part) => {
          if (part instanceof Mesh) box.expandByObject(part, true);
        });
        expect(box.max.y).toBeGreaterThan(1);
        expect(box.max.y).toBeLessThan(1.9);
        expect(box.max.x).toBeLessThan(1.5);
      }
    }
    expect(pairs.size).toBe((FORMS.length * (FORMS.length - 1)) / 2);
    expect(COLLISIONS).toHaveLength(pairs.size);
  });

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
