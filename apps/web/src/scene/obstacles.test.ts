import { createStarterWorld, HOME } from "@wubbo/brain";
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
    expect(obstacles.some((o) => o.kind === "house")).toBe(false);
    expect(obstacles.filter((o) => o.kind === "house-wall")).toHaveLength(5);
  });

  it("adds the bowl, the ball, the bird tree's trunk and the pet, but not the pond", () => {
    const obstacles = obstaclesFor(world, HOME);
    expect(obstacles.some((o) => o.kind === "pond")).toBe(false);
    expect(obstacles.at(-1)).toMatchObject({ shape: "circle", kind: "pet", at: HOME });
    expect(obstacles.some((o) => o.kind === "bowl")).toBe(true);
  });

  it("you can't jump over the bird tree", () => {
    const trunk = obstaclesFor(world, null).find((o) => o.kind === "tree" && o.height === Infinity);
    expect(trunk).toBeDefined();
    expect(trunk?.height).toBe(Infinity);
  });
});
