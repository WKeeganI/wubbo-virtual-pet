import { bearing, createStarterWorld, distance, travel } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import {
  campfireStrength,
  fishingFacing,
  nearestWater,
  rowingBoat,
  sandcastleBuilt,
  sandcastleFacing,
  swimmingPose,
} from "./outings.ts";

const world = createStarterWorld();
const [lake, bigLake] = world.waters;
if (!lake || !bigLake) throw new Error("the starter world has two lakes");
/** Where the pet gets in: on the shore, on the side facing town. */
const shore = travel(lake.at, 2.4, lake.radius + 1);

/** The smallest turn between two bearings, radians. */
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe("the pet's boat", () => {
  it("pops into the water just out from where the pet got in, bow towards the middle", () => {
    const launched = rowingBoat(lake, shore, 0);
    expect(distance(launched.position, lake.at)).toBeLessThan(lake.radius);
    expect(distance(launched.position, shore)).toBeLessThan(3);
    expect(turn(launched.facing, bearing(launched.position, lake.at))).toBeLessThan(1e-6);
  });

  it("rows out, then slowly round the lake, staying well out on the water", () => {
    const positions = [8, 30, 60, 90].map((s) => rowingBoat(lake, shore, s).position);
    for (const p of positions) expect(distance(p, lake.at)).toBeLessThan(lake.radius * 0.7);
    // About half a metre a second: a gentle row.
    const step = distance(
      rowingBoat(lake, shore, 10).position,
      rowingBoat(lake, shore, 15).position,
    );
    expect(step).toBeGreaterThan(1.5);
    expect(step).toBeLessThan(4);
  });

  it("points its bow along the way it's going, once it's turned", () => {
    const now = rowingBoat(lake, shore, 20);
    const soon = rowingBoat(lake, shore, 21);
    expect(turn(now.facing, bearing(now.position, soon.position))).toBeLessThan(0.1);
  });

  it("goes out on whichever lake is nearest", () => {
    const byTheBigLake = travel(bigLake.at, 1, bigLake.radius + 1);
    expect(nearestWater(byTheBigLake, world.waters)).toBe(bigLake);
    expect(nearestWater(shore, world.waters)).toBe(lake);
    expect(nearestWater(shore, [])).toBeNull();
  });
});

describe("swimming", () => {
  it("wades out from where it got in, then paddles round a little circle a few metres out", () => {
    const start = swimmingPose(lake, shore, 0).position;
    expect(distance(start, shore)).toBeLessThan(2);
    for (const seconds of [5, 20, 40, 60]) {
      const { position } = swimmingPose(lake, shore, seconds);
      // In the water, near where it got in.
      expect(distance(position, lake.at)).toBeLessThan(lake.radius);
      expect(distance(position, shore)).toBeLessThan(7);
    }
    expect(
      distance(swimmingPose(lake, shore, 10).position, swimmingPose(lake, shore, 20).position),
    ).toBeGreaterThan(0.5);
  });
});

describe("fishing", () => {
  it("looks out across the lake", () => {
    const spot = travel(lake.at, 1, lake.radius + 0.9);
    const facing = fishingFacing(spot, world.waters);
    expect(facing).not.toBeNull();
    expect(turn(facing ?? 0, bearing(spot, lake.at))).toBeLessThan(1e-6);
  });

  it("has nowhere to look with no water", () => {
    expect(fishingFacing(shore, [])).toBeNull();
  });
});

describe("building a sandcastle", () => {
  it("sits with its back to the lake, building up the beach", () => {
    const facing = sandcastleFacing(shore, world.waters);
    if (facing === null) throw new Error("no facing");
    const ahead = travel(shore, facing, 1);
    expect(distance(ahead, lake.at)).toBeGreaterThan(distance(shore, lake.at));
  });

  it("starts as a heap of sand and is finished a little before the pet is done", () => {
    const total = 25 * 60;
    expect(sandcastleBuilt(total, total)).toBe(0);
    expect(sandcastleBuilt(total / 2, total)).toBeGreaterThan(0.5);
    expect(sandcastleBuilt(total * 0.1, total)).toBe(1);
    expect(sandcastleBuilt(0, total)).toBe(1);
  });

  it("has nowhere to face with no water", () => {
    expect(sandcastleFacing(shore, [])).toBeNull();
  });
});

describe("the campfire", () => {
  it("burns brightly at bedtime and dies down to embers by morning", () => {
    const night = 8 * 3600;
    expect(campfireStrength(night, night)).toBeCloseTo(1);
    expect(campfireStrength(night / 2, night)).toBeLessThan(0.8);
    expect(campfireStrength(0, night)).toBeGreaterThan(0);
    expect(campfireStrength(0, night)).toBeLessThan(0.2);
  });
});
