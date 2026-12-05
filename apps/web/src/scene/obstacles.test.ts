import { createStarterWorld, HOME } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { obstaclesFor } from "./obstacles.ts";

describe("obstacles for walking around", () => {
  const world = createStarterWorld();

  it("includes the world's trees, bushes and rocks", () => {
    // The very same objects are passed through, so check by identity: a deep comparison of
    // each against all the others would be millions of comparisons with thousands of trees.
    const obstacles = new Set(obstaclesFor(world, null));
    const missing = world.obstacles.filter((o) => o.shape === "circle" && !obstacles.has(o));
    expect(missing).toEqual([]);
  });

  it("buildings are walls with a doorway, not solid boxes, so you can walk in", () => {
    const obstacles = obstaclesFor(world, null);
    expect(obstacles.some((o) => o.kind === "cottage-0")).toBe(false);
    expect(obstacles.filter((o) => o.kind === "cottage-0-wall")).toHaveLength(5);
  });

  /** The first of a kind of wild thing, by name. */
  const first = (name: string) => {
    const found = world.objects.find((o) => o.name === name);
    if (!found) throw new Error(`no ${name}`);
    return found;
  };

  it("adds the berry bushes, the bird trees' trunks and the pet, but not the springs", () => {
    const obstacles = obstaclesFor(world, HOME);
    expect(obstacles.some((o) => o.kind === first("berry bush").id)).toBe(true);
    expect(obstacles.some((o) => o.kind === first("bird tree").id)).toBe(true);
    expect(obstacles.some((o) => o.kind === first("spring").id)).toBe(false);
    expect(obstacles.at(-1)).toMatchObject({ shape: "circle", kind: "pet", at: HOME });
  });

  it("you can't jump over a bird tree", () => {
    const trunk = obstaclesFor(world, null).find((o) => o.kind === first("bird tree").id);
    expect(trunk?.height).toBe(Infinity);
  });
});
