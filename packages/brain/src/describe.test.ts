import { describe, expect, it } from "vitest";
import {
  describeActivity,
  describeEvent,
  explainDecision,
  formatSimTime,
  summarizeActivities,
} from "./describe.ts";
import type { BrainEvent } from "./events.ts";
import { createPet } from "./pet.ts";
import { createRng } from "./rng.ts";
import { decide } from "./scoring.ts";
import { createStarterWorld } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

describe("describing the pet", () => {
  it("uses the pet's own name", () => {
    expect(describeActivity(createPet({ name: "Pebble" }))).toBe("Pebble is deciding what to do");
  });

  it("explains a decision by the needs behind it and the next best option", () => {
    const pet = createPet({ name: "Pebble", needs: { hunger: 15 } });
    const { decision } = decide(pet, createStarterWorld(), DEFAULT_TUNING, createRng(1), 0);
    const explanation = explainDecision(decision);
    expect(explanation).toMatch(/^hunger was 15/);
    expect(explanation).toContain("next best:");
  });

  it("logs a decision as just what the pet starts, with no scores or runner-up", () => {
    const pet = createPet({ name: "Pebble", needs: { hunger: 15 } });
    const { decision } = decide(pet, createStarterWorld(), DEFAULT_TUNING, createRng(1), 0);
    const line = describeEvent({ type: "decided", atMs: 0, decision }, "Pebble");
    expect(line).toBe(`Pebble starts ${decision.label}`);
    expect(line).not.toMatch(/\d|next best/);
  });

  it("says when the pet reaches somewhere new, but not every walk through the forest", () => {
    const arrived = (biome: "desert" | "forest", first: boolean): BrainEvent => ({
      type: "arrived",
      atMs: 0,
      biome,
      first,
    });
    expect(describeEvent(arrived("desert", true), "Pebble")).toBe(
      "Pebble reaches the desert for the first time!",
    );
    expect(describeEvent(arrived("desert", false), "Pebble")).toBe("Pebble reaches the desert");
    expect(describeEvent(arrived("forest", false), "Pebble")).toBeNull();
  });

  it("turns events into log lines in plain words, skipping the small ones", () => {
    expect(describeEvent({ type: "needLow", atMs: 0, need: "social", value: 19 }, "Pebble")).toBe(
      "Pebble is feeling lonely",
    );
    expect(describeEvent({ type: "needEmpty", atMs: 0, need: "hunger" }, "Pebble")).toBe(
      "Pebble is desperately hungry!",
    );
    expect(
      describeEvent(
        { type: "started", atMs: 0, actionId: "eat", label: "eating", objectId: "bowl" },
        "Pebble",
      ),
    ).toBeNull();
  });

  it("formats simulated time as day and clock", () => {
    expect(formatSimTime(7 * 3600 * 1000)).toBe("day 1 07:00");
    expect(formatSimTime((24 + 1) * 3600 * 1000 + 5 * 60 * 1000)).toBe("day 2 01:05");
  });

  it("totals the time spent on each action, most first", () => {
    const finished = (label: string, durationSeconds: number): BrainEvent => ({
      type: "finished",
      atMs: 0,
      actionId: label,
      label,
      objectId: null,
      key: label,
      tags: [],
      durationSeconds,
      feeling: 0,
    });
    const summary = summarizeActivities([
      finished("eating", 300),
      finished("sleeping", 7200),
      finished("eating", 300),
    ]);
    expect(summary).toEqual([
      { label: "sleeping", count: 1, seconds: 7200 },
      { label: "eating", count: 2, seconds: 600 },
    ]);
  });
});
