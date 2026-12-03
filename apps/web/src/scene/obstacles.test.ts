import { createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { obstaclesFor } from "./obstacles.ts";

describe("obstacles for walking around", () => {
  const world = createStarterWorld();

  it("includes the world's trees, bushes and rocks", () => {
    const obstacles = obstaclesFor(world, null);
    for (const o of world.obstacles.filter((o) => o.shape === "circle")) {
      expect(obstacles).toContainEqual(o);
    }
  });

  it("buildings are walls with a doorway, not solid boxes, so you can walk in", () => {
    const obstacles = obstaclesFor(world, null);
    // Walk-mode obstacles don't need a kind, but the ones from the world keep theirs.
    const kindOf = (o: object) => ("kind" in o ? o.kind : null);
    expect(obstacles.some((o) => kindOf(o) === "house")).toBe(false);
    expect(obstacles.filter((o) => kindOf(o) === "house-wall")).toHaveLength(5);
  });

  it("adds the bowl, the ball, the bird tree's trunk and the pet, but not the pond", () => {
    const obstacles = obstaclesFor(world, { x: 1, z: 2 });
    const pond = world.objects.find((o) => o.id === "pond")?.position;
    expect(obstacles.some((o) => o.x === pond?.x && o.z === pond.z)).toBe(false);
    expect(obstacles.at(-1)).toMatchObject({ shape: "circle", x: 1, z: 2 });
    const bowl = world.objects.find((o) => o.id === "bowl")?.position;
    expect(obstacles.some((o) => o.x === bowl?.x && o.z === bowl.z)).toBe(true);
  });

  it("you can't jump over the bird tree", () => {
    const tree = world.objects.find((o) => o.id === "tree")?.position;
    const trunk = obstaclesFor(world, null).find((o) => o.x === tree?.x && o.z === tree.z);
    expect(trunk?.height).toBe(Infinity);
  });
});
