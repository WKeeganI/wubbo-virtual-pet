import { describe, expect, it } from "vitest";
import {
  DEAD_ZONE,
  isTap,
  joystickVector,
  KEY_TURN_SPEED,
  mergeInputs,
  TAP_MS,
  TAP_SLOP,
  turnFromKeys,
} from "./joystick.ts";
import type { MoveInput } from "./movement.ts";

const still: MoveInput = {
  forward: 0,
  strafe: 0,
  run: false,
  jump: false,
  fly: false,
  rise: 0,
  turnYaw: 0,
  turnPitch: 0,
};

describe("the joystick", () => {
  it("pushing up walks forward, right strafes right", () => {
    expect(joystickVector(0, -30, 60)).toEqual({ forward: 0.5, strafe: 0, run: false });
    expect(joystickVector(30, 0, 60)).toEqual({ forward: -0, strafe: 0.5, run: false });
  });

  it("a thumb just resting on it does nothing", () => {
    expect(joystickVector(0, -DEAD_ZONE * 60 * 0.5, 60)).toEqual({
      forward: 0,
      strafe: 0,
      run: false,
    });
  });

  it("pushing all the way out runs, and further doesn't go faster", () => {
    const far = joystickVector(0, -500, 60);
    expect(far.forward).toBe(1);
    expect(far.run).toBe(true);
  });

  it("diagonals stay within a full push", () => {
    const diagonal = joystickVector(100, -100, 60);
    expect(Math.hypot(diagonal.forward, diagonal.strafe)).toBeCloseTo(1);
  });
});

describe("keyboard and touch together", () => {
  it("the stronger push wins and turns add up", () => {
    const keys: MoveInput = { ...still, forward: 1, turnYaw: 0.1, rise: 1 };
    const touch: MoveInput = {
      ...still,
      forward: 0.3,
      strafe: -0.5,
      turnYaw: 0.2,
      jump: true,
      fly: true,
      rise: -0.5,
    };
    expect(mergeInputs(keys, touch)).toEqual({
      forward: 1,
      strafe: -0.5,
      run: false,
      jump: true,
      fly: true,
      rise: 1,
      turnYaw: 0.1 + 0.2,
      turnPitch: 0,
    });
  });
});

describe("tapping to jump", () => {
  it("a quick touch that doesn't move is a tap", () => {
    expect(isTap(120, 3)).toBe(true);
  });

  it("holding a finger down, or sliding it, isn't", () => {
    expect(isTap(TAP_MS + 50, 0)).toBe(false);
    expect(isTap(100, TAP_SLOP + 5)).toBe(false);
  });
});

describe("looking with the arrow keys", () => {
  it("turns at a steady speed: a second of the right arrow turns right by the yaw speed", () => {
    expect(turnFromKeys(1, 0, 1 / 60).turnYaw * 60).toBeCloseTo(-KEY_TURN_SPEED.yaw);
  });

  it("up looks up", () => {
    expect(turnFromKeys(0, 1, 0.05).turnPitch).toBeGreaterThan(0);
  });

  it("a bad frame time turns nothing", () => {
    expect(turnFromKeys(1, 1, Number.NaN)).toEqual({ turnYaw: -0, turnPitch: 0 });
  });
});
