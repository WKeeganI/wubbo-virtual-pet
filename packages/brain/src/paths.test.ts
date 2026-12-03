import { describe, expect, it } from "vitest";
import { isWalkable, lineIsClear, routeTo, travelDistance } from "./paths.ts";
import { hidingSpots } from "./scoring.ts";
import { createStarterWorld } from "./starter-world.ts";
import { distance } from "./vec.ts";
import type { Obstacle, World } from "./world.ts";

/** An empty 20 m square with whatever obstacles a test needs. */
function worldWith(obstacles: Obstacle[]): World {
  return { version: 1, halfSize: 10, objects: [], freeActions: [], obstacles, meadows: [] };
}

const wall: Obstacle = {
  shape: "box",
  kind: "wall",
  x: 0,
  z: 0,
  halfWidth: 0.5,
  halfDepth: 6,
  height: 2,
};

describe("finding the way", () => {
  it("goes straight when nothing's in the way", () => {
    const route = routeTo(worldWith([]), { x: -5, z: 0 }, { x: 5, z: 0 });
    expect(route).toEqual({ waypoints: [{ x: 5, z: 0 }], length: 10 });
  });

  it("goes around a wall, never through it", () => {
    const world = worldWith([wall]);
    const from = { x: -5, z: 0 };
    const to = { x: 5, z: 0 };
    const route = routeTo(world, from, to);
    expect(route).not.toBeNull();
    expect(route?.waypoints.at(-1)).toEqual(to);
    let previous = from;
    for (const point of route?.waypoints ?? []) {
      expect(lineIsClear(world, previous, point)).toBe(true);
      previous = point;
    }
    expect(route?.length).toBeGreaterThan(10);
  });

  it("straightens the route into a few legs rather than a zig-zag of cells", () => {
    const route = routeTo(worldWith([wall]), { x: -5, z: 0 }, { x: 5, z: 0 });
    expect(route?.waypoints.length).toBeLessThanOrEqual(5);
  });

  it("the quick distance agrees with the full route, give or take the grid", () => {
    const world = worldWith([wall]);
    const from = { x: -5, z: 1 };
    const to = { x: 5, z: -1 };
    const quick = travelDistance(world, from, to);
    const full = routeTo(world, from, to)?.length ?? Infinity;
    expect(quick).toBeGreaterThanOrEqual(distance(from, to));
    expect(Math.abs(quick - full)).toBeLessThan(2);
  });

  it("says when there's no way through", () => {
    const fence: Obstacle = {
      shape: "box",
      kind: "wall",
      x: 0,
      z: 0,
      halfWidth: 0.5,
      halfDepth: 20,
      height: 2,
    };
    const world = worldWith([fence]);
    expect(routeTo(world, { x: -5, z: 0 }, { x: 5, z: 0 })).toBeNull();
    expect(travelDistance(world, { x: -5, z: 0 }, { x: 5, z: 0 })).toBe(Infinity);
  });

  it("keeps the pet's width clear of obstacles", () => {
    const rock: Obstacle = { shape: "circle", kind: "rock", x: 0, z: 0, radius: 1, height: 1 };
    const world = worldWith([rock]);
    expect(isWalkable(world, { x: 1.2, z: 0 })).toBe(false);
    expect(isWalkable(world, { x: 2.5, z: 0 })).toBe(true);
  });
});

describe("the starter garden", () => {
  const world = createStarterWorld();

  it("is laid out the same way every time", () => {
    expect(createStarterWorld().obstacles).toEqual(world.obstacles);
  });

  it("has groves, bushes, rocks, a house and a shed", () => {
    const kinds = new Set(world.obstacles.map((o) => o.kind));
    for (const kind of ["tree", "bush", "rock", "house", "shed"]) expect(kinds).toContain(kind);
  });

  it("has patches of long grass, clear of everything the pet uses so it stays easy to see", () => {
    expect(world.meadows.length).toBeGreaterThanOrEqual(4);
    for (const meadow of world.meadows) {
      for (const object of world.objects) {
        expect(
          Math.hypot(object.position.x - meadow.x, object.position.z - meadow.z),
        ).toBeGreaterThan(meadow.radius);
      }
    }
  });

  it("every hiding spot in the long grass can be reached from everything the pet uses", () => {
    const spots = hidingSpots(world);
    expect(spots.length).toBeGreaterThanOrEqual(world.meadows.length);
    for (const spot of spots) {
      for (const object of world.objects) {
        expect(travelDistance(world, object.position, spot)).toBeLessThan(Infinity);
      }
    }
  });

  it("everything the pet uses can be stood at, and reached from everything else", () => {
    for (const object of world.objects) {
      expect(isWalkable(world, object.position)).toBe(true);
      for (const other of world.objects) {
        expect(travelDistance(world, object.position, other.position)).toBeLessThan(Infinity);
      }
    }
  });
});
