import { createPet, type ActionDef, type PetState } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { placePet } from "./placement.ts";

const eat: ActionDef = {
  id: "eat",
  label: "eating",
  durationSeconds: 60,
  effects: { hunger: 10 },
  tags: ["food"],
};
const bowlAt = { x: 4, z: 0 };
const north = { x: 0, z: 1 };

function heading(position: { x: number; z: number }, kind: "moving" | "performing"): PetState {
  const pet = createPet({ name: "Wubbo", position });
  const commitment = { action: eat, objectId: "bowl", target: bowlAt, path: [bowlAt] };
  return {
    ...pet,
    activity: kind === "moving" ? { kind, commitment } : { kind, commitment, remainingSeconds: 30 },
  };
}

describe("placing the pet in the scene", () => {
  it("draws a walking pet exactly where the brain says, facing where it's going", () => {
    const placement = placePet(heading({ x: 0, z: 0 }, "moving"), north);
    expect(placement.position).toEqual({ x: 0, z: 0 });
    expect(placement.facing).toEqual({ x: 1, z: 0 });
  });

  it("stops beside the bowl instead of standing in it", () => {
    // The brain has the pet at the bowl's centre; it should be drawn 0.95 m back.
    const arriving = placePet(heading({ x: 3.9, z: 0 }, "moving"), north);
    const eating = placePet(heading(bowlAt, "performing"), arriving.facing);
    expect(eating.position.x).toBeCloseTo(4 - 0.95);
    expect(eating.position.z).toBeCloseTo(0);
    expect(eating.facing).toEqual({ x: 1, z: 0 });
  });

  it("partway along a route around something, it's drawn where it is, facing the next turn", () => {
    const pet = heading({ x: 0, z: 0 }, "moving");
    const detour: PetState = {
      ...pet,
      activity: {
        kind: "moving",
        commitment: {
          action: eat,
          objectId: "bowl",
          target: bowlAt,
          path: [{ x: 0, z: 3 }, bowlAt],
        },
      },
    };
    const placement = placePet(detour, { x: 1, z: 0 });
    expect(placement.position).toEqual({ x: 0, z: 0 });
    expect(placement.facing).toEqual({ x: 0, z: 1 });
  });

  it("an idle pet keeps facing the way it was", () => {
    const placement = placePet(createPet({ name: "Wubbo" }), north);
    expect(placement.facing).toBe(north);
    expect(placement.lift).toBe(0);
  });
});
