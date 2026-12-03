import { createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { obstaclesFor } from "./obstacles.ts";

describe("obstacles for walking around", () => {
  const world = createStarterWorld();

  it("includes the world's trees, bushes, rocks and buildings", () => {
    const obstacles = obstaclesFor(world, null);
    for (const o of world.obstacles) expect(obstacles).toContainEqual(o);
  });

  it("adds the bowl, the ball and the bird tree's trunk, and the pet, but not the pond", () => {
    const obstacles = obstaclesFor(world, { x: 1, z: 2 });
    const extras = obstacles.slice(world.obstacles.length);
    expect(extras).toHaveLength(4);
    const pond = world.objects.find((o) => o.id === "pond")?.position;
    expect(extras.some((o) => o.x === pond?.x && o.z === pond.z)).toBe(false);
    expect(extras.at(-1)).toMatchObject({ shape: "circle", x: 1, z: 2 });
  });

  it("you can't jump over the bird tree", () => {
    const tree = world.objects.find((o) => o.id === "tree")?.position;
    const trunk = obstaclesFor(world, null).find((o) => o.x === tree?.x && o.z === tree.z);
    expect(trunk?.height).toBe(Infinity);
  });
});
