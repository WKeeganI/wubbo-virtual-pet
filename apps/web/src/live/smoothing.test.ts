import { distance, HOME, offset } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { createSceneClock, SNAP_DISTANCE, smoothPosition } from "./smoothing.ts";

/** A spot `east` metres east of home. */
const east = (metres: number) => offset(HOME, metres, 0);

describe("smoothPosition", () => {
  it("walks towards the server's position instead of hopping", () => {
    const shown = smoothPosition(HOME, east(1), 1, 0.1);
    expect(distance(HOME, shown)).toBeCloseTo(0.125);
    expect(distance(shown, east(1))).toBeCloseTo(0.875);
  });

  it("keeps walking between one-second updates, even when one arrives slightly late", () => {
    let shown = HOME;
    let lastTick = 0;
    let target = east(1);
    for (let frame = 1; frame <= 180; frame++) {
      if (frame === 67 || frame === 121) {
        lastTick = frame - 1;
        target = east(frame === 67 ? 2 : 3);
      }
      const next = smoothPosition(shown, target, 1, 1 / 60, (frame - lastTick) / 60);
      expect(distance(shown, next)).toBeGreaterThan(0.012);
      expect(distance(shown, next)).toBeLessThan(0.021);
      shown = next;
    }
    expect(smoothPosition(shown, target, 1, 1, 2)).toEqual(target);
  });

  it("stops exactly on the target rather than overshooting", () => {
    expect(smoothPosition(HOME, east(0.05), 1, 0.1)).toEqual(east(0.05));
  });

  it("jumps straight there when it's far off", () => {
    const target = east(SNAP_DISTANCE + 1);
    expect(smoothPosition(HOME, target, 1, 0.016)).toEqual(target);
  });
});

describe("the live scene clock", () => {
  it("moves every frame through uneven ticks and repeated interaction messages", () => {
    const clock = createSceneClock();
    clock.sync(12_000, 0, true);
    let last = 12_000;
    for (let at = 10; at <= 5000; at += 10) {
      if (at === 1100) clock.sync(13_000, at);
      if (at === 1600) clock.sync(13_000, at);
      if (at === 1910) clock.sync(14_000, at);
      if (at === 3050) clock.sync(15_000, at);
      if (at === 4000) clock.sync(16_000, at);
      const now = clock.advance(at);
      expect(now - last).toBeGreaterThan(9.3);
      expect(now - last).toBeLessThan(10.7);
      last = now;
    }
    expect(last).toBeCloseTo(17_000);
  });

  it("stops predicting during an outage and resyncs after a reconnect", () => {
    const clock = createSceneClock();
    clock.sync(50_000, 1000, true);
    expect(clock.advance(2000)).toBe(51_000);
    expect(clock.advance(9000)).toBe(52_000);
    clock.sync(58_000, 9000, true);
    expect(clock.advance(9016)).toBe(58_016);
  });
});
