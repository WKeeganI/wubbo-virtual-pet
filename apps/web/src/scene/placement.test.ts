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
import { clearOfObjects, placePet, USE_SPOTS } from "./placement.ts";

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
  // (Named, not id-ed: placePet falls back to the id as the name when not given the objects.)
  const commitment = { action: eat, objectId: "berry bush", target: bowlAt, path };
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

  it("stops beside a berry bush instead of standing in it", () => {
    // The brain has the pet at the bush's centre; it should be drawn 0.95 m back, facing it.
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

describe("never inside something it's finished with", () => {
  const tree = { id: "tree", name: "tree", position: at(10, 0), actions: [] };
  const standOff = USE_SPOTS.tree?.standOff ?? 0;

  it("draws the pet back from the bird tree once it's done chatting, where it was standing", () => {
    // The brain leaves it at the tree's middle; it was drawn chatting a little to the west.
    const wasDrawn = at(10 - standOff, 0);
    const drawn = clearOfObjects(tree.position, [tree], wasDrawn);
    expect(distance(drawn, tree.position)).toBeCloseTo(standOff, 5);
    expect(distance(drawn, wasDrawn)).toBeLessThan(0.01);
  });

  it("leaves the pet where it is when it's clear of everything", () => {
    const somewhere = at(3, 3);
    expect(clearOfObjects(somewhere, [tree], somewhere)).toEqual(somewhere);
  });

  it("sits down beside the tree, not in its trunk, after a chat", () => {
    const sitting: PetState = {
      ...createPet({ name: "Wubbo", position: tree.position }),
      activity: {
        kind: "performing",
        commitment: {
          action: {
            id: "sit",
            label: "sitting",
            durationSeconds: 300,
            effects: {},
            tags: ["rest"],
          },
          objectId: null,
          target: tree.position,
          path: [],
        },
        remainingSeconds: 200,
      },
    };
    const placement = placePet(sitting, north, { objects: [tree], lastDrawn: at(10, -standOff) });
    expect(distance(placement.position, tree.position)).toBeCloseTo(standOff, 5);
  });
});
