import { describe, expect, it } from "vitest";
import { DAY_MS, HOUR_MS, hourOfDay, nightness, perceivedNeeds } from "./clock.ts";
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

describe("how needs feel at different times of day", () => {
  const needs = { hunger: 60, energy: 60, fun: 60, social: 60, hygiene: 60 };

  it("at night the pet feels more tired, and everything else feels less pressing", () => {
    const felt = perceivedNeeds(needs, at(23), tuning);
    expect(felt.energy).toBe(60 - tuning.nightTiredness);
    expect(felt.hunger).toBe(60 + tuning.nightCalm);
  });

  it("in the day the pet feels less tired than it is", () => {
    const felt = perceivedNeeds(needs, at(12), tuning);
    expect(felt.energy).toBe(60 + tuning.dayAlertness);
    expect(felt.hunger).toBe(60);
  });
});
