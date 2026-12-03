/**
 * The needs every pet has. Each is a number from 0 (desperate) to 100 (fully satisfied)
 * that drifts down over time.
 */
export const NEED_NAMES = ["hunger", "energy", "fun", "social", "hygiene"] as const;

/** One of the pet's needs, e.g. `"hunger"`. */
export type NeedName = (typeof NEED_NAMES)[number];
