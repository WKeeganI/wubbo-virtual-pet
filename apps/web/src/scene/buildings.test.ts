import {
  bearing,
  createStarterWorld,
  distance,
  distanceToObstacle,
  dot,
  directionAt,
  type Obstacle,
} from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { buildingsOf, DOORWAY, fromBuildingFrame, WALL } from "./buildings.ts";

const world = createStarterWorld();
const all = buildingsOf(world);
const house = all.find((b) => b.kind === "cottage-0");
const cottage = all.find((b) => b.kind === "cottage-1");
const boxOf = (kind: string) =>
  world.obstacles.find(
    (o): o is Extract<Obstacle, { shape: "box" }> => o.kind === kind && o.shape === "box",
  );

describe("buildings you can walk into", () => {
  it("finds every building: each cottage, the first one (once Wubbo's house) included, and the castle", () => {
    const cottages = world.obstacles.filter((o) => o.kind.startsWith("cottage-"));
    expect(all.map((b) => b.kind).sort()).toEqual(
      [...cottages.map((c) => c.kind), "castle"].sort(),
    );
  });

  it("each building's door faces its mat", () => {
    for (const building of all) {
      const mat = world.objects.find((o) => o.id === building.kind)?.position;
      if (!mat) throw new Error("missing mat");
      const towardsMat = bearing(building.at, mat);
      const turn = Math.abs(
        Math.atan2(Math.sin(towardsMat - building.facing), Math.cos(towardsMat - building.facing)),
      );
      expect(turn).toBeLessThan(0.05);
    }
  });

  it("has five walls, leaving a doorway in the front", () => {
    expect(house?.walls).toHaveLength(5);
    const [, , , left, right] = house?.walls ?? [];
    if (!left || !right || !house) throw new Error("missing walls");
    // Between the two front pieces, the gap is the width of the doorway.
    const gap = distance(left.at, right.at) - left.halfWidth - right.halfWidth;
    expect(gap).toBeCloseTo(DOORWAY, 1);
  });

  it("the doorway is open and the walls are solid", () => {
    if (!house) throw new Error("no first cottage");
    const halfD = house.depth / 2;
    const doorway = fromBuildingFrame(house, 0, halfD - WALL / 2);
    const besideDoor = fromBuildingFrame(house, house.width / 2 - 0.5, halfD - WALL / 2);
    const inWall = (p: typeof doorway) => house.walls.some((w) => distanceToObstacle(w, p) <= 0);
    expect(inWall(doorway)).toBe(false);
    expect(inWall(besideDoor)).toBe(true);
  });

  it("the walls fit inside the building's footprint", () => {
    for (const building of [house, cottage]) {
      if (!building) throw new Error("missing building");
      const box = boxOf(building.kind);
      if (!box) throw new Error("missing box");
      for (const wall of building.walls) expect(distanceToObstacle(box, wall.at)).toBeLessThan(0);
    }
  });

  it("the pet has a look round just inside the door, facing out", () => {
    const box = boxOf("cottage-0");
    const inside = house?.inside;
    if (!box || !inside) throw new Error("no first cottage");
    expect(distanceToObstacle(box, inside.position)).toBeLessThan(0);
    expect(inside.lift).toBe(0);
    // Facing out of the door: the way the cottage faces.
    expect(dot(inside.facing, directionAt(inside.position, box.facing))).toBeCloseTo(1, 2);
  });
});
