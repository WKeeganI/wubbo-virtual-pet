import { PLAYER, type PlayerState } from "./movement.ts";

/*
 * The small touches that make walking feel like walking: the camera bobs with your stride,
 * dips when you land, and the view widens a little when you run. Camera-only: none of this
 * changes where you are, so movement.ts stays simple. Plain data, tested like the rest.
 */

export interface Feel {
  /** Where you are in your stride, in radians (one stride = two steps = 2π). */
  readonly phase: number;
  /** How much bob to show, 0 (standing) to about 1 (walking) or more (running). */
  readonly stride: number;
  /** How far the view is pushed down by a landing, metres. Springs back to 0. */
  readonly dip: number;
  /** How much "running" to show, 0 to 1, for widening the view. */
  readonly run: number;
}

export const FEEL = {
  /** Metres covered in one stride (two steps). */
  strideLength: 1.7,
  /** How high the view rises and falls with each step, metres, at walking speed. */
  bobHeight: 0.045,
  /** How quickly the bob fades in and out (per second). */
  strideEase: 8,
  /** Landing dip, metres per m/s of landing speed, up to `maxDip`. */
  dipPerSpeed: 0.03,
  maxDip: 0.2,
  /** How quickly the view springs back after landing (per second). */
  dipRecovery: 9,
  /** How much wider the view gets when running, degrees. */
  runWiden: 6,
  /** How quickly that comes and goes (per second). */
  runEase: 5,
} as const;

export const STILL: Feel = { phase: 0, stride: 0, dip: 0, run: 0 };

/** Moves `value` a fraction of the way to `target`, the same feel at any frame rate. */
function ease(value: number, target: number, rate: number, dt: number): number {
  return value + (target - value) * (1 - Math.exp(-rate * dt));
}

/** Updates the feel for one step of the player, from where they were to where they are. */
export function stepFeel(
  feel: Feel,
  before: PlayerState,
  after: PlayerState,
  dtSeconds: number,
): Feel {
  const dt = Number.isFinite(dtSeconds) ? Math.min(Math.max(dtSeconds, 0), 0.1) : 0;
  if (dt === 0) return feel;
  const walked = Math.hypot(after.x - before.x, after.z - before.z);
  const speed = walked / dt;

  // Bob only while your feet are on the ground and you're actually moving.
  const onFoot = after.grounded && speed > 0.2;
  const stride = ease(feel.stride, onFoot ? speed / PLAYER.walkSpeed : 0, FEEL.strideEase, dt);
  const phase = onFoot
    ? (feel.phase + (walked / FEEL.strideLength) * Math.PI * 2) % (Math.PI * 2)
    : feel.phase;

  // Landing: a dip as deep as the fall was fast, then it springs back.
  let dip = feel.dip * Math.exp(-FEEL.dipRecovery * dt);
  if (!before.grounded && after.grounded) {
    const landingSpeed = Math.max(0, -before.velocityY);
    dip = Math.max(dip, Math.min(FEEL.maxDip, landingSpeed * FEEL.dipPerSpeed));
  }

  const running = onFoot && speed > (PLAYER.walkSpeed + PLAYER.runSpeed) / 2;
  const run = ease(feel.run, running ? 1 : 0, FEEL.runEase, dt);
  return { phase, stride, dip, run };
}

/** How far to move the camera up (or down) from eye height for this feel, metres. */
export function cameraLift(feel: Feel): number {
  // Two bumps per stride (one per step): up as each foot lands.
  const bob = Math.abs(Math.sin(feel.phase)) - 0.5;
  return bob * 2 * FEEL.bobHeight * feel.stride - feel.dip;
}

/** How many degrees to widen the view for this feel. */
export function viewWidening(feel: Feel): number {
  return feel.run * FEEL.runWiden;
}
