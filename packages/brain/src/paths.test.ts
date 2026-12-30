import { describe, expect, it } from "vitest";
import {
  CLEARANCE,
  isWalkable,
  lineIsClear,
  reachableFrom,
  routeTo,
  travelDistance,
} from "./paths.ts";
import {
  between,
  distance,
  distanceToArc,
  offset,
  pointAt,
  scale,
  travel,
  type Point,
} from "./planet.ts";
import { streetCovers } from "./streets.ts";
import { hidingSpots } from "./scoring.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";
import type { Obstacle, World } from "./world.ts";

/** A small bare planet, 10 m in radius (about 63 m round), with whatever a test needs. */
function worldWith(obstacles: Obstacle[]): World {
  return {
    version: 1,
    radius: 10,
    objects: [],
    freeActions: [],
    obstacles,
    meadows: [],
    waters: [],
  };
}

const ORIGIN = pointAt(10, 0, 0);
/** A spot `east` and `north` metres from the origin. */
const at = (east: number, north: number): Point => offset(ORIGIN, east, north);

/** A wall running north–south through the origin, 12 m long. */
const wall: Obstacle = {
  shape: "box",
  kind: "wall",
  at: ORIGIN,
  facing: Math.PI / 2,
  halfWidth: 6,
  halfDepth: 0.5,
  height: 2,
};

function expectClearRoute(world: World, from: Point, to: Point) {
  const route = routeTo(world, from, to);
  expect(route).not.toBeNull();
  expect(route?.waypoints.at(-1)).toEqual(to);
  let previous = from;
  for (const point of route?.waypoints ?? []) {
    expect(lineIsClear(world, previous, point)).toBe(true);
    previous = point;
  }
  return route;
}

describe("finding the way on a planet", () => {
  it("goes straight, along the surface, when nothing's in the way", () => {
    const route = routeTo(worldWith([]), at(-5, 0), at(5, 0));
    expect(route?.waypoints).toEqual([at(5, 0)]);
    expect(route?.length).toBeCloseTo(10);
  });

  it.each([4, 100])("keeps its full width clear of a lamp on a %i metre walk", (metres) => {
    const post = {
      shape: "circle",
      kind: "streetlamp",
      at: HOME,
      radius: 0.2,
      height: 3.1,
    } as const;
    const world = { ...worldWith([post]), radius: createStarterWorld().radius };
    const from = offset(HOME, -metres / 2, 0);
    const to = offset(HOME, metres / 2, 0);
    expect(lineIsClear(world, from, to)).toBe(false);
    const route = expectClearRoute(world, from, to);
    let previous = from;
    for (const point of route?.waypoints ?? []) {
      expect(distanceToArc(post.at, previous, point)).toBeGreaterThanOrEqual(
        CLEARANCE + post.radius,
      );
      previous = point;
    }
  });

  it("goes around a wall, never through it", () => {
    const route = expectClearRoute(worldWith([wall]), at(-5, 0), at(5, 0));
    expect(route?.length).toBeGreaterThan(10);
  });

  it("straightens the route into a few legs rather than a zig-zag of cells", () => {
    const route = routeTo(worldWith([wall]), at(-5, 0), at(5, 0));
    expect(route?.waypoints.length).toBeLessThanOrEqual(5);
  });

  it("the quick distance agrees with the full route, give or take the grid", () => {
    const world = worldWith([wall]);
    const from = at(-5, 1);
    const to = at(5, -1);
    const quick = travelDistance(world, from, to);
    const full = routeTo(world, from, to)?.length ?? Infinity;
    expect(quick).toBeGreaterThanOrEqual(distance(from, to));
    expect(Math.abs(quick - full)).toBeLessThan(2);
  });

  it("goes the long way round the planet when a long wall blocks the short way", () => {
    // A wall most of the way from pole to pole: the way round is over the planet's back,
    // or round one end near a pole.
    const longWall: Obstacle = { ...wall, halfWidth: 14 };
    const route = expectClearRoute(worldWith([longWall]), at(-3, 0), at(3, 0));
    expect(route?.length).toBeGreaterThan(20);
  });

  it("can walk to the far side of the planet: half way round", () => {
    const farSide = pointAt(10, 0, Math.PI);
    expect(travelDistance(worldWith([]), ORIGIN, farSide)).toBeCloseTo(Math.PI * 10, 0);
  });

  it("says when there's no way through: a spot ringed in by rocks", () => {
    const rocks: Obstacle[] = Array.from({ length: 30 }, (_, i) => ({
      shape: "circle",
      kind: "rock",
      at: travel(ORIGIN, (i / 30) * Math.PI * 2, 3),
      radius: 0.5,
      height: 1,
    }));
    const world = worldWith(rocks);
    expect(routeTo(world, at(-6, 0), ORIGIN)).toBeNull();
    expect(travelDistance(world, at(-6, 0), ORIGIN)).toBe(Infinity);
  });

  it("keeps the pet's width clear of obstacles", () => {
    const rock: Obstacle = { shape: "circle", kind: "rock", at: ORIGIN, radius: 1, height: 1 };
    const world = worldWith([rock]);
    expect(isWalkable(world, at(1.2, 0))).toBe(false);
    expect(isWalkable(world, at(2.5, 0))).toBe(true);
  });

  it("a building is solid across its front and from front to back, turned to face its way", () => {
    const shed: Obstacle = { ...wall, kind: "shed", halfWidth: 2, halfDepth: 1 }; // front faces east
    const world = worldWith([shed]);
    expect(isWalkable(world, at(0, 2.2))).toBe(false); // along the front
    expect(isWalkable(world, at(2.2, 0))).toBe(true); // in front of it
  });
});

describe("the starter planet", () => {
  const world = createStarterWorld();

  it("treats every streetlamp in the village as solid", () => {
    const posts = world.obstacles.filter((o) => o.kind === "streetlamp");
    expect(posts.length).toBeGreaterThan(0);
    for (const post of posts) expect(isWalkable(world, post.at)).toBe(false);
  });

  it("takes a modest detour on the cobbles even when a direct walk is clear", () => {
    const door = world.objects.find((o) => o.id === "cottage-5")?.position;
    if (!door) throw new Error("Missing cottage door");
    expect(lineIsClear(world, HOME, door)).toBe(true);
    const route = expectClearRoute(world, HOME, door);
    if (!route) throw new Error("Missing walk to cottage");
    const covered = streetCovers(world);
    let metres = 0;
    let paved = 0;
    let previous = HOME;
    for (const point of route.waypoints) {
      const leg = distance(previous, point);
      metres += leg;
      for (let i = 0; i < 50; i++) {
        if (covered(between(previous, point, i / 50))) paved += leg / 50;
      }
      previous = point;
    }
    expect(route.length).toBeCloseTo(metres);
    expect(paved / metres).toBeGreaterThan(0.85);
    expect(metres).toBeLessThanOrEqual(distance(HOME, door) * 1.2);
    expect(routeTo({ ...world, streets: undefined }, HOME, door)?.waypoints).toEqual([door]);
  });

  it("cuts across grass when the nearest street would take it a long way round", () => {
    const to = offset(HOME, 15, 0);
    const bend = offset(HOME, 7, 10);
    const open = {
      ...world,
      obstacles: [],
      streets: [
        { from: HOME, to: bend },
        { from: bend, to },
      ],
    };
    expect(routeTo(open, HOME, to)?.waypoints).toEqual([to]);
  });

  it("is laid out the same way every time", () => {
    expect(createStarterWorld().obstacles).toEqual(world.obstacles);
  });

  it("has groves, bushes, rocks and cottages, and no house or shed", () => {
    const kinds = new Set(world.obstacles.map((o) => o.kind));
    for (const kind of ["tree", "bush", "rock", "cottage-0", "cottage-1"]) {
      expect(kinds).toContain(kind);
    }
    expect(kinds).not.toContain("house");
    expect(kinds).not.toContain("shed");
  });

  it("has patches of long grass, clear of everything the pet uses so it stays easy to see", () => {
    expect(world.meadows.length).toBeGreaterThanOrEqual(4);
    for (const meadow of world.meadows) {
      for (const object of world.objects) {
        expect(distance(object.position, meadow.at)).toBeGreaterThan(meadow.radius);
      }
    }
  });

  it("every hiding spot can be walked to from home", () => {
    const reachable = reachableFrom(world, HOME);
    const spots = hidingSpots(world);
    expect(spots.filter((spot) => distance(spot, HOME) < 60).length).toBeGreaterThanOrEqual(6);
    for (const spot of spots) expect(reachable(spot)).toBe(true);
  });

  it("everything the pet uses, all over the planet, can be stood at and walked to from home", () => {
    // Joined to home means joined to each other: the walkable ground is one piece.
    const reachable = reachableFrom(world, HOME);
    for (const object of world.objects) {
      expect(isWalkable(world, object.position), object.id).toBe(true);
      expect(reachable(object.position), object.id).toBe(true);
    }
  });

  it("knows somewhere walled in can't be walked to", () => {
    const ring: Obstacle[] = Array.from({ length: 16 }, (_, i) => ({
      shape: "circle",
      kind: "rock",
      at: travel(ORIGIN, (i / 16) * Math.PI * 2, 3),
      radius: 1,
      height: 1,
    }));
    const walled = worldWith(ring);
    expect(reachableFrom(walled, ORIGIN)(ORIGIN)).toBe(true);
    expect(reachableFrom(walled, ORIGIN)(at(6, 0))).toBe(false);
  });

  it("finds its way around the big planet quickly: 100 routes near home in well under a second", () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) {
      const from = travel(HOME, i * 0.7, 5 + (i % 7) * 4);
      const to = travel(HOME, i * 1.9 + 1, 8 + (i % 5) * 5);
      routeTo(world, from, to);
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("somewhere too far round to search still counts as reachable, by an estimate", () => {
    // The far side of the planet: the way is too long to find within the search's limit.
    const farSide = scale(HOME, -1);
    const metres = travelDistance(world, HOME, farSide);
    expect(Number.isFinite(metres)).toBe(true);
    expect(metres).toBeGreaterThanOrEqual(distance(HOME, farSide));
  });
});
