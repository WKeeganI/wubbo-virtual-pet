import { bearing, createStarterWorld, distance, travel } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { campfireStrength, fishingFacing, mooredBoat, rowingBoat } from "./outings.ts";

const world = createStarterWorld();
const [lake] = world.waters;
const mooring = world.objects.find((o) => o.id === "boat")?.position;
if (!lake || !mooring) throw new Error("the starter world has a lake with a boat");

/** The smallest turn between two bearings, radians. */
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe("the boat", () => {
  it("floats just out from its mooring, on the water, bow towards the lake", () => {
    const moored = mooredBoat(lake, mooring);
    expect(distance(moored.position, lake.at)).toBeLessThan(lake.radius);
    expect(distance(moored.position, mooring)).toBeLessThan(3);
    expect(turn(moored.facing, bearing(moored.position, lake.at))).toBeLessThan(1e-6);
  });

  it("rows slowly round the lake, staying well out on the water", () => {
    const positions = [0, 30, 60, 90].map((s) => rowingBoat(lake, mooring, s).position);
    for (const p of positions) expect(distance(p, lake.at)).toBeLessThan(lake.radius * 0.7);
    // About half a metre a second: a gentle row.
    const step = distance(
      rowingBoat(lake, mooring, 0).position,
      rowingBoat(lake, mooring, 5).position,
    );
    expect(step).toBeGreaterThan(1.5);
    expect(step).toBeLessThan(4);
  });

  it("points its bow along the way it's going", () => {
    const now = rowingBoat(lake, mooring, 20);
    const soon = rowingBoat(lake, mooring, 21);
    expect(turn(now.facing, bearing(now.position, soon.position))).toBeLessThan(0.1);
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
    expect(fishingFacing(mooring, [])).toBeNull();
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
