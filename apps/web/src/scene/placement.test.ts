import {
  createPet,
  directionAt,
  distance,
  dot,
  HOME,
  offset,
  type ActionDef,
  type PetState,
  type Point,
} from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { placePet } from "./placement.ts";

const eat: ActionDef = {
  id: "eat",
  label: "eating",
  durationSeconds: 60,
  effects: { hunger: 10 },
  tags: ["food"],
};
/** Spots east and north of home, metres. */
const at = (east: number, north: number) => offset(HOME, east, north);
const bowlAt = at(4, 0);
const north = directionAt(HOME, 0);
const EAST = Math.PI / 2;

function heading(position: Point, kind: "moving" | "performing", path = [bowlAt]): PetState {
  const pet = createPet({ name: "Wubbo", position });
  const commitment = { action: eat, objectId: "bowl", target: bowlAt, path };
  return {
    ...pet,
    activity: kind === "moving" ? { kind, commitment } : { kind, commitment, remainingSeconds: 30 },
  };
}

/** How closely a placement faces a compass bearing: 1 is exactly. */
const facingAlong = (facing: Point, where: Point, bearing: number) =>
  dot(facing, directionAt(where, bearing));

describe("placing the pet on the planet", () => {
  it("draws a walking pet exactly where the brain says, facing where it's going", () => {
    const placement = placePet(heading(HOME, "moving"), north);
    expect(placement.position).toEqual(HOME);
    expect(facingAlong(placement.facing, HOME, EAST)).toBeCloseTo(1, 3);
  });

  it("stops beside the bowl instead of standing in it", () => {
    // The brain has the pet at the bowl's centre; it should be drawn 0.95 m back, facing it.
    const arriving = placePet(heading(at(3.9, 0), "moving"), north);
    const eating = placePet(heading(bowlAt, "performing"), arriving.facing);
    expect(distance(eating.position, bowlAt)).toBeCloseTo(0.95);
    expect(distance(eating.position, at(3.05, 0))).toBeLessThan(0.01);
    // Roughly east: on a ball, "straight on" (a great circle) slowly turns away from due east.
    expect(facingAlong(eating.facing, eating.position, EAST)).toBeCloseTo(1, 2);
  });

  it("partway along a route around something, it's drawn where it is, facing the next turn", () => {
    const placement = placePet(
      heading(HOME, "moving", [at(0, 3), bowlAt]),
      directionAt(HOME, EAST),
    );
    expect(placement.position).toEqual(HOME);
    expect(facingAlong(placement.facing, HOME, 0)).toBeCloseTo(1, 3);
  });

  it("an idle pet keeps facing the way it was", () => {
    const placement = placePet(createPet({ name: "Wubbo" }), north);
    expect(facingAlong(placement.facing, HOME, 0)).toBeCloseTo(1, 6);
    expect(placement.lift).toBe(0);
  });
});
