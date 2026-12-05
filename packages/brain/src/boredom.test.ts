import { describe, expect, it } from "vitest";
import { boredomFor, rememberChoice, type RecentAction } from "./boredom.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const HOUR_MS = 3_600_000;
const tuning = DEFAULT_TUNING;

describe("boredom", () => {
  it("an hour spent on something makes the pet bored of it", () => {
    const recent: RecentAction[] = [{ key: "sit", atMs: 0, seconds: 3600 }];
    expect(boredomFor(recent, "sit", 0, tuning)).toBeCloseTo(tuning.boredomPerHour);
  });

  it("counts time, not choices: twelve five-minute sits bore as much as one hour", () => {
    const sits = Array.from({ length: 12 }, () => ({ key: "sit", atMs: 0, seconds: 300 }));
    const hour = [{ key: "sit", atMs: 0, seconds: 3600 }];
    expect(boredomFor(sits, "sit", 0, tuning)).toBeCloseTo(boredomFor(hour, "sit", 0, tuning));
  });

  it("wears off: half as bored after the half-life", () => {
    const recent = [{ key: "sit", atMs: 0, seconds: 3600 }];
    const later = tuning.boredomHalfLifeSeconds * 1000;
    expect(boredomFor(recent, "sit", later, tuning)).toBeCloseTo(tuning.boredomPerHour / 2);
  });

  it("is only about the same action", () => {
    const recent = [{ key: "sit", atMs: 0, seconds: 3600 }];
    expect(boredomFor(recent, "ball.play", 0, tuning)).toBe(0);
  });

  it("forgets choices older than the window", () => {
    const old = { key: "sit", atMs: 0, seconds: 300 };
    const now = tuning.boredomWindowSeconds * 1000 + HOUR_MS;
    const recent = rememberChoice([old], { key: "wander", atMs: now, seconds: 600 }, tuning);
    expect(recent.map((r) => r.key)).toEqual(["wander"]);
  });

  it("gets bored of an activity wherever it's done: one cottage after another is just as dull", () => {
    const recent = [{ key: "cottage-1.explore", atMs: 0, seconds: 3600 }];
    expect(boredomFor(recent, "cottage-2.explore", 0, tuning)).toBeCloseTo(tuning.boredomPerHour);
    expect(boredomFor(recent, "house.explore", 0, tuning)).toBeCloseTo(tuning.boredomPerHour);
    expect(boredomFor(recent, "bowl.eat", 0, tuning)).toBe(0);
  });
});
