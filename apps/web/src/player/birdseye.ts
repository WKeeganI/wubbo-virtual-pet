/*
 * Moving the bird's-eye camera with the keyboard: plain maths, tested like movement.ts. The
 * scene applies the results to the Three.js camera and its orbit controls.
 */

/** Metres per second the view slides across the garden (twice that holding Shift). */
export const PAN_SPEED = 8;
/** How fast the arrow keys swing the view around (radians per second) and raise or lower
 * it (the distance changes by this share per second). */
export const ORBIT_SPEED = { around: 1.6, height: 1.2 } as const;

export interface Point {
  readonly x: number;
  readonly z: number;
}

/**
 * Where the spot the camera looks at slides to. `forward` and `strafe` are -1 to 1 from WASD;
 * forward means "into the screen", worked out from where the camera is relative to the spot.
 * The spot stays within `edge` metres of the centre (the island).
 */
export function panTarget(
  target: Point,
  camera: Point,
  forward: number,
  strafe: number,
  speed: number,
  dtSeconds: number,
  edge: number,
): Point {
  const dt = Number.isFinite(dtSeconds) ? Math.min(Math.max(dtSeconds, 0), 0.1) : 0;
  // "Into the screen" on the ground: from the camera towards the spot it's looking at.
  let intoX = target.x - camera.x;
  let intoZ = target.z - camera.z;
  const length = Math.hypot(intoX, intoZ);
  if (length < 1e-6) {
    intoX = 0;
    intoZ = -1;
  } else {
    intoX /= length;
    intoZ /= length;
  }
  // Right is the "into" direction turned a quarter to the right.
  const rightX = -intoZ;
  const rightZ = intoX;
  let amountForward = forward;
  let amountStrafe = strafe;
  const amount = Math.hypot(forward, strafe);
  if (amount > 1) {
    amountForward /= amount;
    amountStrafe /= amount;
  }
  let x = target.x + (intoX * amountForward + rightX * amountStrafe) * speed * dt;
  let z = target.z + (intoZ * amountForward + rightZ * amountStrafe) * speed * dt;
  const fromCentre = Math.hypot(x, z);
  if (fromCentre > edge) {
    x = (x / fromCentre) * edge;
    z = (z / fromCentre) * edge;
  }
  return { x, z };
}

/** A camera's place around the spot it looks at: distance, and angle around. */
export interface Orbit {
  readonly radius: number;
  /** Angle around the vertical axis (radians). */
  readonly around: number;
}

/**
 * Swings and raises an orbit by the arrow keys. `horizontal` -1 (left) to 1 (right) swings
 * around; `vertical` 1 (up) lifts the camera higher (further away along the same angle) and
 * -1 (down) brings it lower, within `minRadius` and `maxRadius`.
 */
export function orbitByKeys(
  orbit: Orbit,
  horizontal: number,
  vertical: number,
  dtSeconds: number,
  limits: { readonly minRadius: number; readonly maxRadius: number },
): Orbit {
  const dt = Number.isFinite(dtSeconds) ? Math.min(Math.max(dtSeconds, 0), 0.1) : 0;
  // Multiplying (rather than adding) feels even: the same keypress moves as far, relatively,
  // whether you're up close or high above.
  const radius = orbit.radius * Math.exp(vertical * ORBIT_SPEED.height * dt);
  return {
    radius: Math.min(limits.maxRadius, Math.max(limits.minRadius, radius)),
    around: orbit.around + horizontal * ORBIT_SPEED.around * dt,
  };
}
