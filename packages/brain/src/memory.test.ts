import { describe, expect, it } from "vitest";
import type { BrainEvent } from "./events.ts";
import {
  consolidate,
  describeMoment,
  EMPTY_MEMORY,
  favourite,
  momentFor,
  remember,
  type Memory,
  type Moment,
} from "./memory.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const tuning = DEFAULT_TUNING;

function finished(key: string, label: string, feeling: number, atMs = 0): BrainEvent {
  return {
    type: "finished",
    atMs,
    actionId: key,
    label,
    objectId: null,
    key,
    tags: [],
    durationSeconds: 600,
    feeling,
  };
}

const moment = (label: string, feeling: number, atMs = 0): Moment => ({
  atMs,
  kind: "activity",
  key: label,
  label,
  feeling,
});

describe("remembering moments", () => {
  it("remembers an activity that felt like something, and forgets one that didn't", () => {
    expect(momentFor(finished("ball.play", "playing with the ball", 0.8), tuning)).toMatchObject({
      kind: "activity",
      feeling: 0.8,
    });
    expect(momentFor(finished("sit", "sitting", 0.05), tuning)).toBeNull();
  });

  it("a visitor's attention is a happy memory", () => {
    const pat: BrainEvent = { type: "interacted", atMs: 0, kind: "pet", label: "got a pat" };
    expect(momentFor(pat, tuning)?.feeling).toBeGreaterThan(0);
  });

  it("running out of something is a bad memory", () => {
    const starving: BrainEvent = { type: "needEmpty", atMs: 0, need: "hunger" };
    expect(momentFor(starving, tuning)).toMatchObject({
      label: "was desperately hungry",
      feeling: -0.8,
    });
  });

  it("when short-term memory is full, the faintest moment goes", () => {
    let memory: Memory = EMPTY_MEMORY;
    const small = { ...tuning, shortTermLimit: 2 };
    memory = remember(memory, moment("a", 0.9), small);
    memory = remember(memory, moment("faint", 0.2), small);
    memory = remember(memory, moment("b", -0.7), small);
    expect(memory.shortTerm.map((m) => m.label)).toEqual(["a", "b"]);
  });

  it("describes how a moment felt", () => {
    expect(describeMoment(moment("playing with the ball", 0.8))).toBe(
      "loved playing with the ball",
    );
    expect(describeMoment(moment("playing with the ball", 0.3))).toBe(
      "enjoyed playing with the ball",
    );
    expect(describeMoment(moment("napping", -0.3))).toBe("didn't enjoy napping");
  });
});

describe("sleeping on it", () => {
  it("keeps the few moments that stood out and clears short-term memory", () => {
    const memory: Memory = {
      ...EMPTY_MEMORY,
      shortTerm: [moment("a", 0.3), moment("b", 0.9), moment("c", -0.8), moment("d", 0.6)],
    };
    const night = consolidate(memory, { ...tuning, keepPerNight: 2 });
    expect(night.kept.map((m) => m.label).sort()).toEqual(["b", "c"]);
    expect(night.memory.shortTerm).toEqual([]);
    expect(night.memory.longTerm).toEqual(night.kept);
  });

  it("keeps one memory of each kind a night: three lovely games make one memory", () => {
    const memory: Memory = {
      ...EMPTY_MEMORY,
      shortTerm: [moment("ball", 0.9, 1), moment("ball", 0.8, 2), moment("ball", 0.85, 3)],
    };
    expect(consolidate(memory, tuning).kept).toHaveLength(1);
  });

  it("something it already remembers lots of is less remarkable", () => {
    const old = [moment("ball", 0.9), moment("ball", 0.9), moment("ball", 0.9)];
    const memory: Memory = { ...EMPTY_MEMORY, longTerm: old, shortTerm: [moment("ball", 0.5)] };
    expect(consolidate(memory, tuning).kept).toEqual([]);
  });

  it("likes move part of the way towards how an activity felt today", () => {
    const memory: Memory = {
      ...EMPTY_MEMORY,
      shortTerm: [moment("ball", 0.8), moment("ball", 0.4)],
    };
    const like = consolidate(memory, tuning).memory.likes[0];
    expect(like?.key).toBe("ball");
    expect(like?.like).toBeCloseTo(tuning.likeLearningRate * 0.6);
  });

  it("likes for things it hasn't done lately fade", () => {
    const memory: Memory = {
      ...EMPTY_MEMORY,
      likes: [{ key: "ball", label: "playing with the ball", like: 0.5 }],
    };
    expect(consolidate(memory, tuning).memory.likes[0]?.like).toBeCloseTo(
      0.5 * tuning.likeRetention,
    );
  });

  it("names a new favourite once a like is strong enough", () => {
    const memory: Memory = {
      ...EMPTY_MEMORY,
      likes: [{ key: "ball", label: "playing with the ball", like: tuning.favouriteAt - 0.05 }],
      shortTerm: [moment("ball", 1)],
    };
    expect(favourite(memory, tuning)).toBeNull();
    const night = consolidate(memory, tuning);
    expect(night.favourite?.key).toBe("ball");
    expect(night.newFavourite).toBe(true);
    expect(consolidate(night.memory, tuning).newFavourite).toBe(false);
  });
});
