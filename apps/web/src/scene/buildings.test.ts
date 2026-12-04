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
import { buildingsOf, doorwayOf, fromBuildingFrame, WALL } from "./buildings.ts";

const world = createStarterWorld();
const all = buildingsOf(world);
const house = all.find((b) => b.kind === "house");
const shed = all.find((b) => b.kind === "shed");
const boxOf = (kind: string) =>
  world.obstacles.find(
    (o): o is Extract<Obstacle, { shape: "box" }> => o.kind === kind && o.shape === "box",
  );

describe("buildings you can walk into", () => {
  it("finds the house and the shed, each with its door facing its mat", () => {
    for (const building of [house, shed]) {
      if (!building) throw new Error("missing building");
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
    expect(gap).toBeCloseTo(doorwayOf("house"), 1);
  });

  it("the doorway is open and the walls are solid", () => {
    if (!house) throw new Error("no house");
    const halfD = house.depth / 2;
    const doorway = fromBuildingFrame(house, 0, halfD - WALL / 2);
    const besideDoor = fromBuildingFrame(house, house.width / 2 - 0.5, halfD - WALL / 2);
    const inWall = (p: typeof doorway) => house.walls.some((w) => distanceToObstacle(w, p) <= 0);
    expect(inWall(doorway)).toBe(false);
    expect(inWall(besideDoor)).toBe(true);
  });

  it("the walls fit inside the building's footprint", () => {
    const box = boxOf("shed");
    if (!box || !shed) throw new Error("no shed");
    for (const wall of shed.walls) expect(distanceToObstacle(box, wall.at)).toBeLessThan(0);
  });

  it("the pet sleeps inside the house on the bed, facing the door", () => {
    const box = boxOf("house");
    const inside = house?.inside;
    if (!box || !inside) throw new Error("no house");
    expect(distanceToObstacle(box, inside.position)).toBeLessThan(0);
    expect(inside.lift).toBeGreaterThan(0);
    // Facing out of the door: the way the house faces.
    expect(dot(inside.facing, directionAt(inside.position, box.facing))).toBeCloseTo(1, 2);
  });

  it("the shed's front is mostly open: a wider doorway than the house's", () => {
    expect(shed?.doorway).toBeGreaterThan(house?.doorway ?? Infinity);
    const [, , , left, right] = shed?.walls ?? [];
    if (!left || !right) throw new Error("missing walls");
    const gap = distance(left.at, right.at) - left.halfWidth - right.halfWidth;
    expect(gap).toBeCloseTo(doorwayOf("shed"), 1);
  });
});
