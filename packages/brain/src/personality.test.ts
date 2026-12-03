import { describe, expect, it } from "vitest";
import { AVERAGE_PERSONALITY, createPersonality, personalityMultiplier } from "./personality.ts";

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
});
