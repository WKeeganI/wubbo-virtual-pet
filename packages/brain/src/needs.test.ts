import { describe, expect, it } from "vitest";
import { applyNeedChanges, decayNeeds, NEED_NAMES, needsFrom, urgency } from "./needs.ts";

const allAt = (value: number) => needsFrom(() => value);

describe("needs", () => {
  it("a pet has five needs: hunger, energy, fun, social and hygiene", () => {
    expect(NEED_NAMES).toEqual(["hunger", "energy", "fun", "social", "hygiene"]);
  });

  it("each need decays by its own hourly rate", () => {
    const rates = { hunger: 7, energy: 5, fun: 8, social: 4, hygiene: 3 };
    const after = decayNeeds(allAt(80), rates, 2 * 3600);
    expect(after).toEqual({ hunger: 66, energy: 70, fun: 64, social: 72, hygiene: 74 });
  });

  it("needs never drop below 0 or rise above 100", () => {
    expect(decayNeeds(allAt(1), allAt(10), 3600)).toEqual(allAt(0));
    expect(applyNeedChanges(allAt(95), { hunger: 50 }, 1).hunger).toBe(100);
  });

  it("an action's changes can be applied a fraction at a time", () => {
    const halfway = applyNeedChanges(allAt(50), { hunger: 40, hygiene: -10 }, 0.5);
    expect(halfway.hunger).toBe(70);
    expect(halfway.hygiene).toBe(45);
    expect(halfway.fun).toBe(50);
  });
});

describe("urgency", () => {
  it("is 0 for a full need and 1 for an empty one", () => {
    expect(urgency(100)).toBe(0);
    expect(urgency(0)).toBe(1);
  });

  it("grows faster the lower a need gets", () => {
    // Need 20 is missing twice as much as need 60, but should feel four times as urgent.
    expect(urgency(20)).toBeCloseTo(4 * urgency(60));
  });
});
