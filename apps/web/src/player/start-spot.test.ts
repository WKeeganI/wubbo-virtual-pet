import {
  createStarterWorld,
  distance,
  HOME,
  isWalkable,
  lineIsClear,
  travel,
  type Obstacle,
  type World,
} from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { startSpotNear } from "./start-spot.ts";

const world = createStarterWorld();

describe("where a visitor starts", () => {
  it("a few steps from Wubbo, on open ground, with nothing in the way", () => {
    for (const object of world.objects) {
      const spot = startSpotNear(world, object.position);
      expect(distance(spot, object.position)).toBeGreaterThan(3);
      expect(distance(spot, object.position)).toBeLessThan(12);
      expect(isWalkable(world, spot)).toBe(true);
      expect(lineIsClear(world, spot, object.position)).toBe(true);
    }
  });

  it("on the preferred side when it's open", () => {
    const east = Math.PI / 2;
    const spot = startSpotNear(world, HOME, east);
    expect(distance(spot, travel(HOME, east, 4))).toBeLessThan(0.01);
  });

  it("goes round to another side when the preferred one is blocked", () => {
    const rock: Obstacle = {
      shape: "circle",
      kind: "rock",
      at: travel(HOME, 0, 4),
      radius: 1.5,
      height: 1,
    };
    const blocked: World = { ...world, obstacles: [...world.obstacles, rock] };
    const spot = startSpotNear(blocked, HOME, 0);
    expect(isWalkable(blocked, spot)).toBe(true);
    expect(distance(spot, rock.at)).toBeGreaterThan(rock.radius);
  });
});
