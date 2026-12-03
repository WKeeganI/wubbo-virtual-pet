import type { Needs } from "./needs.ts";

/** The numbers that shape how a pet behaves. Tweak these with `pnpm brain:sim`. */
export interface Tuning {
  /** How many points each need loses per hour. */
  readonly decayPerHour: Needs;
  /** Walking speed in metres per second. */
  readonly walkSpeed: number;
  /**
   * The cost of getting up and going to do something. It stops the pet topping up needs
   * that are nearly full. Doing something on the spot (like sitting) is free.
   */
  readonly effort: number;
  /** The largest random bonus added to a score, so near-ties don't always go the same way. */
  readonly jitter: number;
  /** A need dropping below this emits a `needLow` event. */
  readonly lowNeed: number;
  /** Safety limit on state changes within one tick. */
  readonly maxStepsPerTick: number;
}

export const DEFAULT_TUNING: Tuning = {
  decayPerHour: { hunger: 7, energy: 5, fun: 8, social: 4, hygiene: 3 },
  walkSpeed: 1,
  effort: 0.02,
  jitter: 0.005,
  lowNeed: 20,
  maxStepsPerTick: 100,
};
