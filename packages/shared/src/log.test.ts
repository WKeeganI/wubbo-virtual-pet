import { createPet, createStarterWorld, simulate, type BrainEvent } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { logLinesFor } from "./log.ts";

describe("logLinesFor", () => {
  it("writes a line for each new decision and skips a repeat of the same action", () => {
    const { events } = simulate({
      pet: createPet({ name: "Pebble" }),
      world: createStarterWorld(),
      seed: 7,
      durationSeconds: 6 * 3600,
    });
    const { lines } = logLinesFor(events, "Pebble", null);
    const decisions = lines.filter((line) => line.text.startsWith("Pebble starts"));
    expect(decisions.length).toBeGreaterThan(0);
    for (let i = 1; i < decisions.length; i++) {
      expect(decisions[i]?.text).not.toBe(decisions[i - 1]?.text);
    }
  });

  it("carries the last action across calls, so a batch boundary doesn't repeat a line", () => {
    const { events } = simulate({
      pet: createPet({ name: "Pebble" }),
      world: createStarterWorld(),
      seed: 3,
      durationSeconds: 3 * 3600,
    });
    const middle = Math.floor(events.length / 2);
    const first = logLinesFor(events.slice(0, middle), "Pebble", null);
    const second = logLinesFor(events.slice(middle), "Pebble", first.lastActionId);
    expect([...first.lines, ...second.lines]).toEqual(logLinesFor(events, "Pebble", null).lines);
  });

  it("uses the pet's own name and keeps lines in the order things happened", () => {
    const events: BrainEvent[] = [
      { type: "interacted", atMs: 1000, kind: "pet", label: "got a pat" },
      { type: "needLow", atMs: 2000, need: "hunger", value: 19 },
    ];
    expect(logLinesFor(events, "Mochi", null).lines).toEqual([
      { atMs: 1000, text: "Mochi got a pat" },
      { atMs: 2000, text: "Mochi is feeling hungry" },
    ]);
  });
});
