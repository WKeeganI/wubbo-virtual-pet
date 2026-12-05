import { describe, expect, it } from "vitest";
import { cameraLift, FEEL, STILL, stepFeel, viewWidening, type Feel } from "./feel.ts";
import { PLAYER, standingAt, stepPlayer, type MoveInput, type PlayerState } from "./movement.ts";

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
const open = { obstacles: [] };
const FRAME = 1 / 60;

/** Runs the player and its feel together for a number of seconds. */
function run(input: MoveInput, seconds: number, start: PlayerState = standingAt(0, 0, 0)) {
  let player = start;
  let feel: Feel = STILL;
  const lifts: number[] = [];
  for (let t = 0; t < seconds; t += FRAME) {
    const next = stepPlayer(player, input, FRAME, open);
    feel = stepFeel(feel, player, next, FRAME);
    player = next;
    lifts.push(cameraLift(feel));
  }
  return { player, feel, lifts };
}

describe("how walking feels", () => {
  it("standing still doesn't bob", () => {
    const { lifts } = run(still, 1);
    expect(Math.max(...lifts.map(Math.abs))).toBe(0);
  });

  it("walking bobs the view gently up and down", () => {
    const { lifts } = run({ ...still, forward: 1 }, 2);
    const recent = lifts.slice(-60);
    const range = Math.max(...recent) - Math.min(...recent);
    expect(range).toBeGreaterThan(FEEL.bobHeight);
    expect(range).toBeLessThan(FEEL.bobHeight * 3);
  });

  it("the bob fades away after you stop", () => {
    const walking = run({ ...still, forward: 1 }, 1);
    let feel = walking.feel;
    let player = walking.player;
    for (let i = 0; i < 90; i++) {
      const next = stepPlayer(player, still, FRAME, open);
      feel = stepFeel(feel, player, next, FRAME);
      player = next;
    }
    expect(feel.stride).toBeLessThan(0.01);
  });

  it("running widens the view; walking doesn't", () => {
    expect(viewWidening(run({ ...still, forward: 1 }, 1).feel)).toBeLessThan(0.5);
    expect(viewWidening(run({ ...still, forward: 1, run: true }, 1).feel)).toBeGreaterThan(
      FEEL.runWiden * 0.9,
    );
  });

  it("landing from a jump dips the view, then it springs back", () => {
    let player = stepPlayer(standingAt(0, 0, 0), { ...still, jump: true }, FRAME, open);
    let feel: Feel = STILL;
    let deepest = 0;
    for (let i = 0; i < 150; i++) {
      const next = stepPlayer(player, still, FRAME, open);
      feel = stepFeel(feel, player, next, FRAME);
      player = next;
      deepest = Math.max(deepest, feel.dip);
    }
    expect(deepest).toBeGreaterThan(PLAYER.jumpSpeed * FEEL.dipPerSpeed * 0.8);
    expect(feel.dip).toBeLessThan(0.01);
  });

  it("a bad frame time changes nothing", () => {
    const feel: Feel = { phase: 1, stride: 1, dip: 0.1, run: 0 };
    expect(stepFeel(feel, standingAt(0, 0, 0), standingAt(1, 1, 0), Number.NaN)).toEqual(feel);
  });
});
