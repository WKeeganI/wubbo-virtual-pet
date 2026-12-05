import type { MoveInput } from "./movement.ts";

/** Below this (as a share of the stick's reach) a thumb resting on the stick does nothing. */
export const DEAD_ZONE = 0.12;
/** Pushing past this (as a share of the reach) runs. */
export const RUN_AT = 0.9;

/**
 * Where a thumb is on the joystick, as walking input. `dx` and `dy` are pixels from where the
 * thumb first touched (screen y grows downwards, so pushing up is walking forward). The stick
 * reaches `reach` pixels; further than that counts as fully pushed.
 */
export function joystickVector(
  dx: number,
  dy: number,
  reach: number,
): { forward: number; strafe: number; run: boolean } {
  const distance = Math.hypot(dx, dy);
  if (reach <= 0 || distance < DEAD_ZONE * reach) return { forward: 0, strafe: 0, run: false };
  const amount = Math.min(1, distance / reach);
  return {
    forward: (-dy / distance) * amount,
    strafe: (dx / distance) * amount,
    run: amount >= RUN_AT,
  };
}

/**
 * Keyboard and touch together: whichever is pushing harder wins each direction, turns add up,
 * and a jump or a run from either counts.
 */
export function mergeInputs(a: MoveInput, b: MoveInput): MoveInput {
  const stronger = (x: number, y: number) => (Math.abs(x) >= Math.abs(y) ? x : y);
  return {
    forward: stronger(a.forward, b.forward),
    strafe: stronger(a.strafe, b.strafe),
    run: a.run || b.run,
    jump: a.jump || b.jump,
    // Two presses on one frame (a key and a button) shouldn't cancel out.
    fly: a.fly || b.fly,
    rise: stronger(a.rise, b.rise),
    turnYaw: a.turnYaw + b.turnYaw,
    turnPitch: a.turnPitch + b.turnPitch,
  };
}

/** A touch shorter than this… */
export const TAP_MS = 250;
/** …that moved less than this many pixels is a tap (a jump), not a slide or a drag. */
export const TAP_SLOP = 10;

/** Whether a touch that lasted `durationMs` and moved `movedPx` was a tap. */
export function isTap(durationMs: number, movedPx: number): boolean {
  return durationMs < TAP_MS && movedPx < TAP_SLOP;
}

/** How fast the arrow keys turn you, radians per second (left/right, then up/down). */
export const KEY_TURN_SPEED = { yaw: 2.2, pitch: 1.4 } as const;

/**
 * How far the arrow keys turn you in one frame. `horizontal` is -1 (left) to 1 (right) and
 * `vertical` is -1 (down) to 1 (up). Turning right is negative yaw in this convention.
 */
export function turnFromKeys(
  horizontal: number,
  vertical: number,
  dtSeconds: number,
): { turnYaw: number; turnPitch: number } {
  const dt = Number.isFinite(dtSeconds) ? Math.min(Math.max(dtSeconds, 0), 0.1) : 0;
  return {
    turnYaw: -horizontal * KEY_TURN_SPEED.yaw * dt,
    turnPitch: vertical * KEY_TURN_SPEED.pitch * dt,
  };
}
