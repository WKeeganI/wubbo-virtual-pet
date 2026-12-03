import { createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { obstaclesFor } from "./obstacles.ts";

describe("obstacles in the garden", () => {
  it("includes the tree, bed, bowl, ball and the pet, but you can wade into the pond", () => {
    const world = createStarterWorld();
    const obstacles = obstaclesFor(world, { x: 1, z: 2 });
    const pond = world.objects.find((o) => o.id === "pond");
    expect(obstacles).toHaveLength(world.objects.length);
    expect(obstacles.some((o) => o.x === pond?.position.x && o.z === pond.position.z)).toBe(false);
    expect(obstacles.at(-1)).toMatchObject({ x: 1, z: 2 });
  });

  it("you can't jump over the tree", () => {
    const world = createStarterWorld();
    const tree = world.objects.find((o) => o.id === "tree");
    const obstacle = obstaclesFor(world, { x: 0, z: 0 }).find(
      (o) => o.x === tree?.position.x && o.z === tree.position.z,
    );
    expect(obstacle?.height).toBe(Infinity);
  });
});
