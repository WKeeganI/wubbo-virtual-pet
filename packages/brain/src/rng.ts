/**
 * A seeded random number generator. The brain never calls `Math.random()`: the caller
 * creates one of these from a seed and passes it in, so the same seed always produces the
 * same pet.
 */
export interface Rng {
  /** The next number in the sequence, in [0, 1). */
  next(): number;
  /** The current position in the sequence. `createRng(rng.state)` resumes from here. */
  readonly state: number;
}

/**
 * Creates a generator using mulberry32: tiny, fast, and its whole state is one 32-bit
 * number, which makes it trivial to save and restore. Not suitable for cryptography.
 */
export function createRng(seed: number): Rng {
  // `>>> 0` turns any number into an unsigned 32-bit integer (like a cast to uint in C#).
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    // A getter, like a C# get-only property computed on each read.
    get state() {
      return state;
    },
  };
}

/** A number in [min, max). */
export function randomBetween(rng: Rng, min: number, max: number): number {
  return min + rng.next() * (max - min);
}
