import { describe, expect, it } from "vitest";
import {
  angleBetween,
  bearing,
  between,
  distance,
  distanceToArc,
  dot,
  frameAt,
  lengthOf,
  localOffset,
  moveTowards,
  offset,
  pointAt,
  randomPoint,
  travel,
  type Point,
} from "./planet.ts";
import { createRng } from "./rng.ts";

const R = 20;
const equator = pointAt(R, 0, 0);
const northPole = pointAt(R, Math.PI / 2, 0);
const DEG = Math.PI / 180;

function expectClose(a: Point, b: Point, digits = 6) {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
  expect(a.z).toBeCloseTo(b.z, digits);
}

describe("points on a small planet", () => {
  it("every point is on the surface: exactly the radius from the centre", () => {
    for (const p of [equator, northPole, pointAt(R, 0.7, 2.1), pointAt(R, -1.2, -3)]) {
      expect(lengthOf(p)).toBeCloseTo(R);
    }
  });

  it("distance is along the surface: a quarter of the way round is a quarter of the circumference", () => {
    expect(distance(equator, northPole)).toBeCloseTo((Math.PI / 2) * R);
    expect(distance(equator, pointAt(R, 0, Math.PI))).toBeCloseTo(Math.PI * R);
  });

  it("measures tiny distances accurately", () => {
    const step = travel(equator, 0, 0.001);
    expect(distance(equator, step)).toBeCloseTo(0.001, 9);
  });

  it("up points out of the ground; north and east lie flat on it, at right angles", () => {
    for (const p of [equator, pointAt(R, 0.5, 1), northPole, pointAt(R, -Math.PI / 2, 0)]) {
      const { up, north, east } = frameAt(p);
      expect(lengthOf(up)).toBeCloseTo(1);
      expect(dot(up, north)).toBeCloseTo(0);
      expect(dot(up, east)).toBeCloseTo(0);
      expect(dot(north, east)).toBeCloseTo(0);
    }
  });

  it("at the equator, north points at the north pole and east is the way longitude grows", () => {
    expect(bearing(equator, northPole)).toBeCloseTo(0);
    expect(bearing(equator, pointAt(R, 0, 10 * DEG))).toBeCloseTo(Math.PI / 2);
    expect(bearing(equator, pointAt(R, 0, -10 * DEG))).toBeCloseTo((3 * Math.PI) / 2);
    expect(bearing(equator, pointAt(R, -10 * DEG, 0))).toBeCloseTo(Math.PI);
  });

  it("walking a bearing goes that far, in that direction", () => {
    const start = pointAt(R, 0.3, 0.4);
    const end = travel(start, 1.1, 7);
    expect(distance(start, end)).toBeCloseTo(7);
    expect(bearing(start, end)).toBeCloseTo(1.1);
  });

  it("keep walking straight and you come back round to where you started", () => {
    const start = pointAt(R, 0.3, 0.4);
    expectClose(travel(start, 2, Math.PI * 2 * R), start);
  });

  it("an offset east and north can be read back from where you started", () => {
    const start = pointAt(R, -0.4, 2);
    const moved = offset(start, 3, -4);
    const back = localOffset(start, moved);
    expect(back.east).toBeCloseTo(3);
    expect(back.north).toBeCloseTo(-4);
  });

  it("halfway between two points is equally far from both, on the surface", () => {
    const a = pointAt(R, 0.2, 0.1);
    const b = pointAt(R, -0.5, 1.4);
    const mid = between(a, b, 0.5);
    expect(lengthOf(mid)).toBeCloseTo(R);
    expect(distance(a, mid)).toBeCloseTo(distance(mid, b));
  });

  it("moving towards a point stops on arrival, and goes only as far as asked", () => {
    const target = travel(equator, 0.5, 5);
    expect(moveTowards(equator, target, 10)).toBe(target);
    expect(distance(equator, moveTowards(equator, target, 2))).toBeCloseTo(2);
  });

  it("random points cover the whole planet evenly, as many in the north as the south", () => {
    const rng = createRng(1);
    let north = 0;
    for (let i = 0; i < 4000; i++) {
      const p = randomPoint(rng, R);
      expect(lengthOf(p)).toBeCloseTo(R);
      if (p.y > 0) north++;
    }
    expect(north / 4000).toBeGreaterThan(0.46);
    expect(north / 4000).toBeLessThan(0.54);
  });

  it("the angle between opposite points is half a turn", () => {
    expect(angleBetween(equator, pointAt(R, 0, Math.PI))).toBeCloseTo(Math.PI);
  });
});

describe("distance from a trail", () => {
  const a = pointAt(R, 0, 0);
  const b = pointAt(R, 0, 40 * DEG);

  it("is how far off the trail you are, beside it", () => {
    const beside = travel(pointAt(R, 0, 20 * DEG), 0, 3); // 3 m north of the middle
    expect(distanceToArc(beside, a, b)).toBeCloseTo(3);
  });

  it("past either end, is how far it is to that end", () => {
    const past = pointAt(R, 0, 50 * DEG);
    expect(distanceToArc(past, a, b)).toBeCloseTo(distance(past, b));
  });

  it("is zero on the trail", () => {
    expect(distanceToArc(pointAt(R, 0, 10 * DEG), a, b)).toBeCloseTo(0);
  });
});
