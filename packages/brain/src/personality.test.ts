import { describe, expect, it } from "vitest";
import {
  AVERAGE_PERSONALITY,
  createPersonality,
  personalityMultiplier,
  traitAffinity,
} from "./personality.ts";

describe("personality", () => {
  it("an average personality doesn't change how appealing anything is", () => {
    expect(personalityMultiplier(AVERAGE_PERSONALITY, ["rest"])).toBe(1);
    expect(personalityMultiplier(AVERAGE_PERSONALITY, ["play", "social"])).toBe(1);
  });

  it("a lazy pet finds rest more appealing and play less appealing", () => {
    const lazy = createPersonality({ lazy: 1 });
    expect(personalityMultiplier(lazy, ["rest"])).toBeGreaterThan(1);
    expect(personalityMultiplier(lazy, ["play"])).toBeLessThan(1);
  });

  it("an energetic (negative lazy) pet is the other way round", () => {
    const energetic = createPersonality({ lazy: -1 });
    expect(personalityMultiplier(energetic, ["rest"])).toBeLessThan(1);
    expect(personalityMultiplier(energetic, ["play"])).toBeGreaterThan(1);
  });

  it("traits you don't mention are average", () => {
    expect(createPersonality({ playful: 0.5 })).toEqual({ ...AVERAGE_PERSONALITY, playful: 0.5 });
  });

  it("affinity: a lazy pet enjoys resting and dislikes exploring, from -1 to 1", () => {
    const lazy = createPersonality({ lazy: 1 });
    expect(traitAffinity(lazy, ["rest"])).toBe(1);
    expect(traitAffinity(lazy, ["explore"])).toBe(-0.5);
    expect(traitAffinity(AVERAGE_PERSONALITY, ["play"])).toBe(0);
  });

  it("affinity stays within -1 and 1 however strongly traits pile up", () => {
    const keen = createPersonality({ playful: 1, lazy: -1 });
    expect(traitAffinity(keen, ["play"])).toBe(1);
  });
});
