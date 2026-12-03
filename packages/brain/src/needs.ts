/**
 * The needs every pet has. Each is a number from 0 (desperate) to 100 (fully satisfied)
 * that drifts down over time.
 */
export const NEED_NAMES = ["hunger", "energy", "fun", "social", "hygiene"] as const;

/** One of the pet's needs, e.g. `"hunger"`. */
// `(typeof NEED_NAMES)[number]` turns the array's values into a union type:
// "hunger" | "energy" | ... TypeScript's usual replacement for a C# enum.
export type NeedName = (typeof NEED_NAMES)[number];

/** A value for every need. `Record<K, V>` is a typed dictionary with exactly the keys K. */
export type Needs = Readonly<Record<NeedName, number>>;

/** A change to some needs, e.g. `{ hunger: +45, hygiene: -3 }`. */
export type NeedChanges = Readonly<Partial<Record<NeedName, number>>>;

export const NEED_MIN = 0;
export const NEED_MAX = 100;

/** Builds a `Needs` object by asking `valueFor` for each need. */
export function needsFrom(valueFor: (need: NeedName) => number): Needs {
  return {
    hunger: valueFor("hunger"),
    energy: valueFor("energy"),
    fun: valueFor("fun"),
    social: valueFor("social"),
    hygiene: valueFor("hygiene"),
  };
}

export function clampNeed(value: number): number {
  return Math.min(NEED_MAX, Math.max(NEED_MIN, value));
}

/**
 * How pressing a need is, from 0 (satisfied) to 1 (empty). It's squared, so a need at 20
 * feels much more than twice as urgent as one at 60. That's what makes a starving pet drop
 * everything to eat while a slightly peckish one carries on playing.
 */
export function urgency(value: number): number {
  const lack = (NEED_MAX - clampNeed(value)) / NEED_MAX;
  return lack * lack;
}

/** Lowers every need by its hourly decay rate over `dtSeconds`. */
export function decayNeeds(needs: Needs, decayPerHour: Needs, dtSeconds: number): Needs {
  const hours = dtSeconds / 3600;
  return needsFrom((need) => clampNeed(needs[need] - decayPerHour[need] * hours));
}

/** Applies `fraction` (0 to 1) of `changes` to the needs. */
export function applyNeedChanges(needs: Needs, changes: NeedChanges, fraction: number): Needs {
  return needsFrom((need) => clampNeed(needs[need] + (changes[need] ?? 0) * fraction));
}
