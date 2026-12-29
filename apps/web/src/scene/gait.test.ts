import { describe, expect, it } from "vitest";
import {
  advanceGait,
  footAt,
  playBounce,
  STANDING,
  STEP_LENGTH,
  turnStep,
  waddle,
} from "./gait.ts";

describe("walking on the planet", () => {
  it("plants one foot while the other swings forward, swapping each step", () => {
    const gait = { ...STANDING, weight: 1 };
    for (let i = 0; i < 40; i++) {
      const phase = i / 20;
      const side = i < 20 ? 1 : -1;
      const foot = footAt({ ...gait, phase }, side);
      const next = footAt({ ...gait, phase: phase + 1 / 20 }, side);
      expect(foot.y).toBe(0);
      expect(foot.z - next.z).toBeCloseTo(STEP_LENGTH / 20);
      if (i % 20 !== 0) expect(footAt({ ...gait, phase }, -side).y).toBeGreaterThan(0);
    }
    expect(waddle({ ...gait, phase: 0.5 }).shift).toBeGreaterThan(0);
    expect(waddle({ ...gait, phase: 1.5 }).shift).toBeLessThan(0);
  });

  it("takes the same steps at 30 and 120 fps and settles without marching in place", () => {
    function walk(fps: number) {
      let gait = STANDING;
      for (let i = 0; i < fps; i++) gait = advanceGait(gait, 1 / fps, 0, 1 / fps);
      return gait;
    }
    const moving = walk(30);
    expect(moving.phase).toBeCloseTo(walk(120).phase, 8);
    expect(moving.weight).toBeCloseTo(1);
    expect(advanceGait(moving, 1, 0, 0)).toEqual(moving);
    const stopped = advanceGait(moving, 0, 0, 1);
    expect(stopped.phase).toEqual(moving.phase);
    expect(stopped.weight).toBeCloseTo(0);
    expect(advanceGait(STANDING, 20, 0, 1 / 60).phase).toBeLessThan(0.1);
  });

  it("turns the short way without snapping and banks only while walking", () => {
    const step = turnStep(-Math.PI, 1 / 60);
    expect(step).toBeGreaterThan(-0.1);
    expect(step).toBeLessThan(0);
    expect(advanceGait(STANDING, 1 / 60, step, 1 / 60).bank).toBeLessThan(0);
    expect(advanceGait(STANDING, 0, step, 1 / 60).bank).toBe(0);
    expect(turnStep(0.01, 0.1)).toBeLessThan(0.01);
  });

  it("lands before compressing and rebounds without sinking through the ground", () => {
    expect(playBounce(0.27).hop).toBeCloseTo(0.45);
    expect(playBounce(0.54).hop).toBe(0);
    expect(playBounce(0.54).squash).toBeLessThan(1);
    expect(playBounce(0.6).squash).toBe(1);
  });
});
