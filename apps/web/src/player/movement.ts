/*
 * Walking around the garden in first person: plain data in, plain data out, no Three.js and
 * no DOM, so it's tested like the brain. The scene turns a PlayerState into a camera.
 *
 * Coordinates match the world: x and z on the ground, y up. Yaw 0 looks towards -z (the way
 * a Three.js camera looks by default); positive yaw turns left.
 */

export interface PlayerState {
  /** Feet position. y is height above the ground (0 when standing). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Upward speed, metres per second. */
  readonly velocityY: number;
  /** Which way you're facing, in radians. */
  readonly yaw: number;
  /** Looking up (+) or down (−), in radians. */
  readonly pitch: number;
  readonly grounded: boolean;
}

export interface MoveInput {
  /** -1 (back) to 1 (forward). */
  readonly forward: number;
  /** -1 (left) to 1 (right). */
  readonly strafe: number;
  readonly run: boolean;
  /** True on the frame the jump key goes down. */
  readonly jump: boolean;
  /** How far to turn this frame, radians (from the mouse or a drag). */
  readonly turnYaw: number;
  readonly turnPitch: number;
}

/** Something you can't walk through: a circle on the ground, this tall. */
export interface Obstacle {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Jump higher than this and you clear it. */
  readonly height: number;
}

export interface PlayerWorld {
  /** You stay within this distance of the centre (the island's edge). */
  readonly edgeRadius: number;
  readonly obstacles: readonly Obstacle[];
}

export const PLAYER = {
  /** Metres per second. */
  walkSpeed: 3,
  runSpeed: 6,
  /** Take-off speed of a jump: about 0.9 m high. */
  jumpSpeed: 5.2,
  gravity: 15,
  /** How wide you are, for bumping into things. */
  radius: 0.35,
  /** Where your eyes are above your feet. */
  eyeHeight: 1.4,
  /** You can look nearly, but not quite, straight up or down. */
  maxPitch: Math.PI / 2 - 0.05,
} as const;

/** Standing on the ground at a spot, facing a direction. */
export function standingAt(x: number, z: number, yaw: number): PlayerState {
  return { x, y: 0, z, velocityY: 0, yaw, pitch: 0, grounded: true };
}

/** The yaw that faces from one point towards another. */
export function yawTowards(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Moves the player one step: turn, walk, jump and fall, then stay out of things. */
export function stepPlayer(
  state: PlayerState,
  input: MoveInput,
  dtSeconds: number,
  world: PlayerWorld,
): PlayerState {
  const dt = Number.isFinite(dtSeconds) ? clamp(dtSeconds, 0, 0.1) : 0;
  const yaw = state.yaw + input.turnYaw;
  const pitch = clamp(state.pitch + input.turnPitch, -PLAYER.maxPitch, PLAYER.maxPitch);

  // Walk relative to where you're facing. A diagonal isn't faster than straight ahead.
  let forward = clamp(input.forward, -1, 1);
  let strafe = clamp(input.strafe, -1, 1);
  const amount = Math.hypot(forward, strafe);
  if (amount > 1) {
    forward /= amount;
    strafe /= amount;
  }
  const speed = input.run ? PLAYER.runSpeed : PLAYER.walkSpeed;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // Forward is (-sin, -cos) for this yaw convention; right is (cos, -sin).
  let x = state.x + (-sin * forward + cos * strafe) * speed * dt;
  let z = state.z + (-cos * forward - sin * strafe) * speed * dt;

  // Jumping and falling.
  let velocityY = state.velocityY;
  if (input.jump && state.grounded) velocityY = PLAYER.jumpSpeed;
  velocityY -= PLAYER.gravity * dt;
  let y = state.y + velocityY * dt;
  let grounded = false;
  if (y <= 0) {
    y = 0;
    velocityY = 0;
    grounded = true;
  }

  // Bump into things you're not high enough to clear: push out to the edge of each circle.
  for (const obstacle of world.obstacles) {
    if (y >= obstacle.height) continue;
    const dx = x - obstacle.x;
    const dz = z - obstacle.z;
    const distance = Math.hypot(dx, dz);
    const minimum = obstacle.radius + PLAYER.radius;
    if (distance >= minimum) continue;
    if (distance < 1e-6) {
      // Exactly in the middle: step out the way you came from.
      x = obstacle.x + Math.sin(yaw) * minimum;
      z = obstacle.z + Math.cos(yaw) * minimum;
    } else {
      x = obstacle.x + (dx / distance) * minimum;
      z = obstacle.z + (dz / distance) * minimum;
    }
  }

  // Stay on the island.
  const fromCentre = Math.hypot(x, z);
  const edge = world.edgeRadius - PLAYER.radius;
  if (fromCentre > edge) {
    x = (x / fromCentre) * edge;
    z = (z / fromCentre) * edge;
  }

  return { x, y, z, velocityY, yaw, pitch, grounded };
}
