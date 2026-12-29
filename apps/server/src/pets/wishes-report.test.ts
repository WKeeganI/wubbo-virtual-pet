import { createPet, createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { ago, formatWishes } from "./wishes-report.ts";

const world = createStarterWorld();
const NOW = 1_800_000_000_000;
const HOUR_MS = 3_600_000;

describe("the wish list", () => {
  it("lists wishes most asked first, with what the pet thinks of each, and removals apart", () => {
    const playful = createPet({ name: "Pebble", personality: { playful: 1 } });
    const text = formatWishes(
      [
        {
          shape: "should",
          words: ["build-a-snowman"],
          count: 41,
          lastAskedAt: NOW - 2 * HOUR_MS,
          grantedAt: null,
        },
        {
          shape: "there-should-be",
          words: ["a-castle", "place-the-deep-forest"],
          count: 23,
          lastAskedAt: NOW,
          grantedAt: null,
        },
        {
          shape: "doesnt-like",
          words: ["here-the-rain"],
          count: 9,
          lastAskedAt: NOW - 30 * HOUR_MS,
          grantedAt: null,
        },
      ],
      playful,
      world,
      NOW,
    );
    const lines = text.split("\n");
    expect(lines[0]).toBe("Wishes");
    expect(text).toMatch(/1\.\s+Pebble, you should build a snowman\s+41\s+2 h ago\s+loves it/);
    expect(text).toMatch(/2\.\s+There should be a castle in the deep forest\s+23/);
    expect(text).toContain("Things to remove");
    expect(text).toMatch(/Pebble doesn't like the rain\s+9\s+30 h ago/);
  });

  it("includes feature requests and the pet's opinion in the private ranking", () => {
    const rows = [
      {
        shape: "look-great",
        words: ["feature-a-striped-tail"],
        count: 7,
        lastAskedAt: NOW,
        grantedAt: null,
      },
    ];
    const pet = createPet({ name: "Wubbo", personality: { playful: 1 } });
    expect(formatWishes(rows, pet, world, NOW)).toMatch(
      /You'd look great with a striped tail\s+7\s+0 min ago\s+loves it/,
    );
  });

  it("marks wishes that have come true", () => {
    const text = formatWishes(
      [{ shape: "should", words: ["fly-a-kite"], count: 3, lastAskedAt: NOW, grantedAt: NOW }],
      createPet({ name: "Pebble" }),
      world,
      NOW,
    );
    expect(text).toMatch(/Pebble, you should fly a kite\s+3\s+0 min ago\s+granted ✓/);
  });

  it("says so when nobody has wished for anything", () => {
    expect(formatWishes([], createPet({ name: "Pebble" }), world, NOW)).toBe(
      "Nobody has wished for anything for Pebble yet.",
    );
  });

  it("says how long ago in plain words", () => {
    expect(ago(3 * 60_000)).toBe("3 min ago");
    expect(ago(5 * HOUR_MS)).toBe("5 h ago");
    expect(ago(4 * 24 * HOUR_MS)).toBe("4 days ago");
  });
});
