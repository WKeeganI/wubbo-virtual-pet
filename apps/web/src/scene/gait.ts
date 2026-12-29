/** In the model's own metres. Each step spans half a left-right cycle. */
export const STEP_LENGTH = 0.36;

export interface Gait {
  readonly phase: number;
  readonly weight: number;
  readonly bank: number;
}

export const STANDING: Gait = { phase: 0, weight: 0, bank: 0 };

/** Cap angular speed on sharp corners, then ease into the last few degrees. */
export function turnStep(angle: number, dt: number) {
  const limit = 5.5 * dt;
  return Math.min(limit, Math.max(-limit, angle * (1 - Math.exp(-dt * 10))));
}

/** Advance from actual travel. A stopped pet settles, and a reconnect never spins its legs. */
export function advanceGait(previous: Gait, metres: number, turn: number, dt: number): Gait {
  if (dt <= 0) return previous;
  const travel = Math.max(0, Math.min(metres, 1.6 * dt));
  const ease = 1 - Math.exp(-dt * 17);
  const weight = Math.min(1, travel / (0.65 * dt));
  const bank = weight * Math.max(-0.14, Math.min(0.14, (turn / dt) * 0.038));
  return {
    phase: (previous.phase + travel / STEP_LENGTH) % 2,
    weight: previous.weight + (weight - previous.weight) * ease,
    bank: previous.bank + (bank - previous.bank) * ease,
  };
}

export function waddle({ phase, weight, bank }: Gait) {
  const sway = Math.sin(phase * Math.PI) * weight;
  const rise = Math.sin(phase * Math.PI) ** 2;
  return {
    shift: sway * 0.074 + bank * 0.44,
    roll: -sway * 0.079 - bank,
    rise: weight * rise * 0.059,
    squash: weight * (rise * 0.091 - 0.051),
    swing: -Math.cos(phase * Math.PI) * weight,
  };
}

/** The planted foot moves back by exactly the distance travelled. Its partner swings past. */
export function footAt({ phase, weight }: Gait, side: number) {
  const step = (phase + (side < 0 ? 1 : 0)) % 2;
  const t = step % 1;
  const lift = step < 1 ? 0 : Math.sin(Math.PI * t) ** 2;
  // Match the planted foot's velocity at lift-off and touchdown.
  const forward = step < 1 ? 0.5 - t : -0.5 - t + 2 * t * t * (3 - 2 * t);
  return {
    z: weight * STEP_LENGTH * forward,
    y: weight * lift * 0.126,
    pitch: weight * lift * (0.5 - t) * 1.75,
  };
}

/** A ball chase has a short push-off, an airborne arc, then a springy landing. */
export function playBounce(t: number) {
  const beat = (t % 0.6) / 0.6;
  const flight = Math.max(0, Math.min(1, (beat - 0.08) / 0.74));
  const lift = 4 * flight * (1 - flight);
  const compression = Math.max(0, 1 - Math.abs(beat - 0.9) / 0.1);
  return {
    hop: 0.45 * lift,
    squash: 1 + 0.07 * lift - 0.17 * compression,
    lean: -0.1 * lift,
    eyesOpen: 1,
  };
}
