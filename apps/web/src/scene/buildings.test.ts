import { createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { buildingsOf, DOORWAY } from "./buildings.ts";

const world = createStarterWorld();
const [house, shed] = (() => {
  const all = buildingsOf(world);
  return [all.find((b) => b.kind === "house"), all.find((b) => b.kind === "shed")];
})();

describe("buildings you can walk into", () => {
  it("finds the house and the shed, with doors facing their mats", () => {
    expect(house?.side).toBe("south");
    expect(shed?.side).toBe("west");
  });

  it("has five walls, leaving a doorway in the front", () => {
    expect(house?.walls).toHaveLength(5);
    // The two front pieces leave a gap the width of the doorway between them.
    const [, , , left, right] = house?.walls ?? [];
    const gap =
      (right?.x ?? 0) - (right?.halfWidth ?? 0) - ((left?.x ?? 0) + (left?.halfWidth ?? 0));
    expect(gap).toBeCloseTo(DOORWAY);
  });

  it("the walls of a sideways building are turned to match", () => {
    const back = shed?.walls[0];
    // The shed's door faces west, so its back wall runs north-south: deeper than it is wide.
    expect(back?.halfDepth).toBeGreaterThan(back?.halfWidth ?? Infinity);
  });

  it("the pet sleeps inside the house on the bed, facing the door", () => {
    const inside = house?.inside;
    const box = world.obstacles.find((o) => o.kind === "house");
    expect(box?.shape).toBe("box");
    if (box?.shape !== "box" || !inside) return;
    expect(Math.abs(inside.position.x - box.x)).toBeLessThan(box.halfWidth);
    expect(Math.abs(inside.position.z - box.z)).toBeLessThan(box.halfDepth);
    expect(inside.lift).toBeGreaterThan(0);
    expect(inside.facing.z).toBeCloseTo(1); // the house's door faces south (+z)
  });
});
