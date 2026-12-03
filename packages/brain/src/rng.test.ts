import { describe, expect, it } from "vitest";
import { createRng, randomBetween } from "./rng.ts";

const take = (count: number, next: () => number) => Array.from({ length: count }, next);

describe("seeded random numbers", () => {
  it("the same seed always produces the same sequence", () => {
    const a = createRng(42);
    const b = createRng(42);
    expect(take(100, () => a.next())).toEqual(take(100, () => b.next()));
  });

  it("different seeds produce different sequences", () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(take(10, () => a.next())).not.toEqual(take(10, () => b.next()));
  });

  it("every number is between 0 (inclusive) and 1 (exclusive)", () => {
    const rng = createRng(7);
    for (const value of take(10_000, () => rng.next())) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("a saved state resumes exactly where the sequence left off", () => {
    const original = createRng(99);
    take(50, () => original.next());
    const resumed = createRng(original.state);
    expect(take(20, () => resumed.next())).toEqual(take(20, () => original.next()));
  });

  it("randomBetween stays inside its range", () => {
    const rng = createRng(3);
    for (const value of take(1000, () => randomBetween(rng, -5, 5))) {
      expect(value).toBeGreaterThanOrEqual(-5);
      expect(value).toBeLessThan(5);
    }
  });
});
