import { describe, expect, it } from "vitest";
import {
  asBedtime,
  DAY_MS,
  HOUR_MS,
  hourOfDay,
  nightness,
  perceivedNeeds,
  sleepiness,
} from "./clock.ts";
import type { ActionDef } from "./world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const tuning = DEFAULT_TUNING;
const at = (hour: number) => hour * HOUR_MS;

describe("the pet's clock", () => {
  it("tells the hour of the day on any day", () => {
    expect(hourOfDay(at(13.5))).toBe(13.5);
    expect(hourOfDay(3 * DAY_MS + at(7))).toBe(7);
  });

  it("is fully night between night's start and end, and fully day at noon", () => {
    expect(nightness(at(23), tuning)).toBe(1);
    expect(nightness(at(2), tuning)).toBe(1);
    expect(nightness(at(12), tuning)).toBe(0);
  });

  it("dusk and dawn are gradual", () => {
    const { startHour, endHour, rampHours } = tuning.night;
    expect(nightness(at(startHour - rampHours / 2), tuning)).toBeCloseTo(0.5);
    expect(nightness(at(endHour + rampHours / 2), tuning)).toBeCloseTo(0.5);
    expect(nightness(at(startHour - rampHours), tuning)).toBe(0);
  });
});

describe("the pet's own hours", () => {
  it("gets sleepy just before half past midnight and stays sleepy until six", () => {
    expect(sleepiness(at(21), tuning)).toBe(0);
    expect(sleepiness(at(23.5), tuning)).toBe(0);
    expect(sleepiness(at(0), tuning)).toBeCloseTo(0.5);
    expect(sleepiness(at(0.5), tuning)).toBe(1);
    expect(sleepiness(at(3), tuning)).toBe(1);
    expect(sleepiness(at(5.9), tuning)).toBe(1);
  });

  it("is wide awake the moment it's six, ready for the day", () => {
    expect(sleepiness(at(6), tuning)).toBe(0);
    expect(sleepiness(at(12), tuning)).toBe(0);
  });

  it("stays up a while after dark: sleepiness isn't darkness", () => {
    expect(nightness(at(23), tuning)).toBe(1);
    expect(sleepiness(at(23), tuning)).toBe(0);
  });
});

describe("a night's sleep", () => {
  /** A usual night: midnight to six, +90 energy. */
  const night: ActionDef = {
    id: "sleep",
    label: "camping out for the night",
    durationSeconds: 6 * 3600,
    effects: { energy: 90 },
    tags: ["rest"],
  };

  it("lasts until six whenever the pet beds down, with energy to match", () => {
    const late = asBedtime(night, at(1), tuning);
    expect(late?.durationSeconds).toBe(5 * 3600);
    expect(late?.effects.energy).toBeCloseTo(75);
    const early = asBedtime(night, at(23.75), tuning);
    expect(early?.durationSeconds).toBe(6.25 * 3600);
    expect(early?.effects.energy).toBeCloseTo(93.75);
  });

  it("isn't on offer in the day or the evening, nor just before it's time to get up", () => {
    expect(asBedtime(night, at(14), tuning)).toBeNull();
    expect(asBedtime(night, at(22), tuning)).toBeNull();
    expect(asBedtime(night, at(5.8), tuning)).toBeNull();
  });

  it("leaves anything that isn't a night's sleep as it is", () => {
    const nap = { ...night, id: "nap" };
    expect(asBedtime(nap, at(14), tuning)).toBe(nap);
  });
});

describe("how needs feel at different times of day", () => {
  const needs = { hunger: 60, energy: 60, fun: 60, social: 60, hygiene: 60 };

  it("at bedtime the pet feels more tired, and everything else feels less pressing", () => {
    const felt = perceivedNeeds(needs, at(2), tuning);
    expect(felt.energy).toBe(60 - tuning.nightTiredness);
    expect(felt.hunger).toBe(60 + tuning.nightCalm);
  });

  it("in the day the pet feels less tired than it is", () => {
    const felt = perceivedNeeds(needs, at(12), tuning);
    expect(felt.energy).toBe(60 + tuning.dayAlertness);
    expect(felt.hunger).toBe(60);
  });
});
