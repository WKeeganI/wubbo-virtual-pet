import { describe, expect, it } from "vitest";
import { distance, distanceToArc, travel, type Point } from "./planet.ts";
import {
  alongTo,
  loopSeconds,
  meetingPoint,
  nearestStop,
  stopsAlong,
  stopsOf,
  trailAt,
  trailLength,
  whereAt,
} from "./roaming.ts";
import { HOME } from "./starter-world.ts";
import type { Roaming, WorldObject } from "./world.ts";

/** A little square loop of four stops 10 m apart, at 1 m/s, stopping 60 s at each. */
const a = HOME;
const b = travel(a, Math.PI / 2, 10);
const c = travel(b, 0, 10);
const d = travel(c, -Math.PI / 2, 10);
const square: Roaming = { legs: [[a], [b], [c], [d]], speed: 1, pauseSeconds: 60 };
const at = (seconds: number) => seconds * 1000;

describe("an animal roaming its loop", () => {
  it("takes as long round as its walking and its stops add up to", () => {
    // About 40 m at 1 m/s, and four stops of a minute.
    expect(loopSeconds(square)).toBeCloseTo(40 + 240, 0);
  });

  it("starts at its first stop, stopped a while, then walks to the next", () => {
    expect(whereAt(square, 0)).toMatchObject({ position: a, moving: false, stop: 0 });
    const walking = whereAt(square, at(65));
    expect(walking.moving).toBe(true);
    expect(distance(walking.position, a)).toBeCloseTo(5, 0);
    expect(whereAt(square, at(71)).position).toEqual(b);
  });

  it("faces the way it's walking", () => {
    expect(whereAt(square, at(65)).heading).toBeCloseTo(Math.PI / 2, 1);
  });

  it("goes round and round, the same at the same time every loop", () => {
    const loop = loopSeconds(square);
    for (const t of [0, 30, 65, 150, 222]) {
      const once = whereAt(square, at(t)).position;
      const again = whereAt(square, at(t + loop * 7)).position;
      expect(distance(once, again)).toBeLessThan(1e-6);
    }
  });

  it("never strays off its trail", () => {
    const trail: Point[] = [a, b, c, d];
    for (let t = 0; t < loopSeconds(square); t += 7) {
      const { position } = whereAt(square, at(t));
      const off = Math.min(
        ...trail.map((p, i) => distanceToArc(position, p, trail[(i + 1) % 4] ?? a)),
      );
      expect(off).toBeLessThan(0.01);
    }
  });

  it("works out where it is before its clock started, too", () => {
    expect(whereAt(square, -at(1)).position).toBeDefined();
  });
});

describe("meeting an animal", () => {
  const rabbits: WorldObject = {
    id: "rabbits-1",
    name: "rabbits",
    position: a,
    actions: [],
    roams: square,
  };

  it("is at the stop nearest where it is now", () => {
    expect(meetingPoint(rabbits, at(10))).toEqual(a);
    // Walking from the second stop to the third, nearly there.
    expect(meetingPoint(rabbits, at(60 + 10 + 60 + 9))).toEqual(c);
  });

  it("is always one of its stops, so the way there can be remembered", () => {
    const stops = stopsOf(square);
    for (let t = 0; t < loopSeconds(square); t += 13) {
      expect(stops).toContainEqual(meetingPoint(rabbits, at(t)));
    }
  });

  it("is just where it is, for something that doesn't roam", () => {
    const tree = { ...rabbits, roams: undefined };
    expect(meetingPoint(tree, at(100))).toEqual(a);
  });
});

describe("an animal's trail", () => {
  it("is as long as its loop", () => {
    expect(trailLength(square)).toBeCloseTo(40, 0);
  });

  it("knows where along it the animal is, the same spot as `whereAt` says", () => {
    for (const t of [0, 30, 65, 150, 222]) {
      const where = whereAt(square, at(t));
      expect(distance(trailAt(square, where.along).position, where.position)).toBeLessThan(1e-6);
    }
  });

  it("has its stops at their places along it", () => {
    stopsAlong(square).forEach((along, i) => {
      const stop = stopsOf(square)[i] ?? a;
      expect(distance(trailAt(square, along).position, stop)).toBeLessThan(1e-9);
    });
  });

  it("goes the short way round: forwards or back, whichever's nearer", () => {
    expect(alongTo(square, 5, 8)).toBeCloseTo(3);
    expect(alongTo(square, 2, 38)).toBeCloseTo(-4, 0);
    expect(alongTo(square, 38, 2)).toBeCloseTo(4, 0);
  });

  it("finds the stop nearest a spot", () => {
    expect(nearestStop(square, travel(c, 0, 1))).toBe(2);
  });
});
