import { describe, expect, it } from "vitest";
import {
  PLAYER,
  standingAt,
  stepPlayer,
  yawTowards,
  type MoveInput,
  type PlayerState,
  type PlayerWorld,
} from "./movement.ts";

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
const open: PlayerWorld = { obstacles: [] };
const FRAME = 1 / 60;

/** Runs the same input for a number of seconds, one frame at a time. */
function hold(state: PlayerState, input: MoveInput, seconds: number, world = open): PlayerState {
  let player = state;
  for (let t = 0; t < seconds; t += FRAME) player = stepPlayer(player, input, FRAME, world);
  return player;
}

describe("walking in first person", () => {
  it("walks forward the way you're facing, at walking speed", () => {
    const player = hold(standingAt(0, 0, 0), { ...still, forward: 1 }, 1);
    expect(player.z).toBeCloseTo(-PLAYER.walkSpeed, 1);
    expect(player.x).toBeCloseTo(0, 5);
  });

  it("runs twice as fast", () => {
    const player = hold(standingAt(0, 0, 0), { ...still, forward: 1, run: true }, 1);
    expect(player.z).toBeCloseTo(-PLAYER.runSpeed, 1);
  });

  it("strafes to the right", () => {
    const player = hold(standingAt(0, 0, 0), { ...still, strafe: 1 }, 1);
    expect(player.x).toBeCloseTo(PLAYER.walkSpeed, 1);
  });

  it("isn't faster going diagonally", () => {
    const player = hold(standingAt(0, 0, 0), { ...still, forward: 1, strafe: 1 }, 1);
    expect(Math.hypot(player.x, player.z)).toBeCloseTo(PLAYER.walkSpeed, 1);
  });

  it("can't look further than nearly straight up", () => {
    const player = stepPlayer(standingAt(0, 0, 0), { ...still, turnPitch: 10 }, FRAME, open);
    expect(player.pitch).toBe(PLAYER.maxPitch);
  });

  it("faces towards something", () => {
    const yaw = yawTowards({ x: 0, z: 0 }, { x: 0, z: -5 });
    const player = hold(standingAt(0, 0, yaw), { ...still, forward: 1 }, 0.5);
    expect(player.z).toBeLessThan(0);
    expect(player.x).toBeCloseTo(0, 5);
  });
});

describe("jumping", () => {
  it("jumps up and lands back on the ground", () => {
    let player = stepPlayer(standingAt(0, 0, 0), { ...still, jump: true }, FRAME, open);
    expect(player.grounded).toBe(false);
    let highest = 0;
    for (let i = 0; i < 120; i++) {
      player = stepPlayer(player, still, FRAME, open);
      highest = Math.max(highest, player.y);
    }
    expect(highest).toBeGreaterThan(0.7);
    expect(player.y).toBe(0);
    expect(player.grounded).toBe(true);
  });

  it("can't jump again in mid-air", () => {
    const up = stepPlayer(standingAt(0, 0, 0), { ...still, jump: true }, FRAME, open);
    const again = stepPlayer(up, { ...still, jump: true }, FRAME, open);
    expect(again.velocityY).toBeLessThan(up.velocityY);
  });
});

describe("bumping into things", () => {
  const tree: PlayerWorld = {
    obstacles: [{ shape: "circle", x: 0, z: -3, radius: 0.4, height: 10 }],
  };

  it("can't walk through the tree", () => {
    const player = hold(standingAt(0, 0, 0), { ...still, forward: 1 }, 3, tree);
    const distance = Math.hypot(player.x - 0, player.z + 3);
    expect(distance).toBeGreaterThanOrEqual(0.4 + PLAYER.radius - 1e-9);
  });

  it("slides around an obstacle when walking past it at an angle", () => {
    const start = standingAt(0.2, 0, 0);
    const player = hold(start, { ...still, forward: 1 }, 3, tree);
    expect(player.z).toBeLessThan(-3);
  });

  it("can jump over something low", () => {
    const bowl: PlayerWorld = {
      obstacles: [{ shape: "circle", x: 0, z: -1.2, radius: 0.5, height: 0.3 }],
    };
    let player = stepPlayer(standingAt(0, 0, 0), { ...still, jump: true }, FRAME, bowl);
    player = hold(player, { ...still, forward: 1 }, 1, bowl);
    expect(player.z).toBeLessThan(-1.2 - 0.5);
  });

  it("can't walk through a building's wall, but slides along it", () => {
    const shed: PlayerWorld = {
      obstacles: [{ shape: "box", x: 0, z: -4, halfWidth: 20, halfDepth: 1, height: 3, turn: 0 }],
    };
    const straight = hold(standingAt(0, 0, 0), { ...still, forward: 1 }, 3, shed);
    expect(straight.z).toBeCloseTo(-3 + PLAYER.radius, 5);
    const angled = hold(standingAt(0, 0, Math.PI / 6), { ...still, forward: 1 }, 3, shed);
    expect(angled.z).toBeCloseTo(-3 + PLAYER.radius, 5);
    expect(angled.x).toBeLessThan(-1);
  });

  it("bumps into a turned wall along its own length, not where an unturned one would be", () => {
    // A wall 2 m in front of you, turned a quarter: it now runs along x, as a long, thin box.
    const turned: PlayerWorld = {
      obstacles: [
        { shape: "box", x: 0, z: -2, halfWidth: 0.2, halfDepth: 10, height: 3, turn: Math.PI / 2 },
      ],
    };
    const walked = hold(standingAt(0, 0, 0), { ...still, forward: 1 }, 3, turned);
    expect(walked.z).toBeCloseTo(-2 + 0.2 + PLAYER.radius, 5);
  });

  it("a NaN frame time moves nothing", () => {
    const player = stepPlayer(standingAt(1, 2, 0), { ...still, forward: 1 }, Number.NaN, open);
    expect([player.x, player.z]).toEqual([1, 2]);
  });
});

describe("flying", () => {
  /** Switches flying on (or off) with one frame's press. */
  const toggle = (state: PlayerState) => stepPlayer(state, { ...still, fly: true }, FRAME, open);
  const tree = { shape: "circle" as const, x: 0, z: -3, radius: 0.5, height: 6 };

  it("G switches flying on, and again switches it off", () => {
    const flying = toggle(standingAt(0, 0, 0));
    expect(flying.flying).toBe(true);
    expect(toggle(flying).flying).toBe(false);
  });

  it("climbs while Space is held, holds its height when let go, and sinks with Q", () => {
    const up = hold(toggle(standingAt(0, 0, 0)), { ...still, rise: 1 }, 1);
    expect(up.y).toBeCloseTo(PLAYER.climbSpeed, 0);
    expect(hold(up, still, 2).y).toBeCloseTo(up.y, 5);
    expect(hold(up, { ...still, rise: -1 }, 0.5).y).toBeLessThan(up.y);
  });

  it("flies faster than you can run, faster still with Shift", () => {
    const flying = toggle(standingAt(0, 0, 0));
    const cruise = hold(flying, { ...still, forward: 1 }, 1);
    const fast = hold(flying, { ...still, forward: 1, run: true }, 1);
    expect(-cruise.z).toBeGreaterThan(PLAYER.runSpeed);
    expect(-fast.z).toBeGreaterThan(-cruise.z * 1.5);
  });

  it("can't fly higher than the ceiling", () => {
    const high = hold(toggle(standingAt(0, 0, 0)), { ...still, rise: 1, run: true }, 20);
    expect(high.y).toBe(PLAYER.maxAltitude);
  });

  it("floats over things lower than it, and still bumps into ones taller", () => {
    const flying = toggle(standingAt(0, 0, 0));
    const above = hold(hold(flying, { ...still, rise: 1 }, 1.5), { ...still, forward: 1 }, 1, {
      obstacles: [tree],
    });
    expect(above.z).toBeLessThan(-3.5); // flew over the 6 m tree... once above 6 m
    const low = hold(flying, { ...still, forward: 1 }, 1, { obstacles: [tree] });
    expect(low.z).toBeGreaterThan(-3); // ...but not when flying low
  });

  it("drifts gently back down when flying's switched off, rather than crashing", () => {
    const high = hold(toggle(standingAt(0, 0, 0)), { ...still, rise: 1 }, 3);
    let falling = toggle(high);
    let fastest = 0;
    while (!falling.grounded) {
      falling = stepPlayer(falling, still, FRAME, open);
      fastest = Math.max(fastest, -falling.velocityY);
    }
    expect(fastest).toBeLessThanOrEqual(PLAYER.maxFallSpeed);
    expect(falling.y).toBe(0);
  });

  it("doesn't jump while flying: Space climbs instead", () => {
    const flying = toggle(standingAt(0, 0, 0));
    const pressed = stepPlayer(flying, { ...still, jump: true }, FRAME, open);
    expect(pressed.velocityY).toBe(0);
  });
});
