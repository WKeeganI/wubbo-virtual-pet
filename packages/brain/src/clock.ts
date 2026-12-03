import { clampNeed, needsFrom, type Needs } from "./needs.ts";
import type { ActionDef } from "./world.ts";
import type { Tuning } from "./tuning.ts";

/*
 * The pet's clock is milliseconds since 00:00 on its first day (on the server, that's real
 * local time of day). These turn it into time of day, and time of day into how sleepy the
 * pet feels.
 */

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/** The hour of the day, 0 to just under 24, with fractions: 13.5 is half past one. */
export function hourOfDay(ms: number): number {
  // `%` can return a negative number for negative input; this keeps it in 0–24.
  return (((ms % DAY_MS) + DAY_MS) % DAY_MS) / HOUR_MS;
}

/** Hours from `from` forward to `to`, wrapping past midnight: 22 → 2 is 4. */
function hoursBetween(from: number, to: number): number {
  return (to - from + 24) % 24;
}

/**
 * How much it's night, from 0 (day) to 1 (night). It eases in over `night.rampHours` before
 * night starts, and eases out over the same after it ends, so dusk and dawn are gradual.
 */
export function nightness(ms: number, tuning: Tuning): number {
  const { startHour, endHour, rampHours } = tuning.night;
  const hour = hourOfDay(ms);
  const nightLength = hoursBetween(startHour, endHour);
  const intoNight = hoursBetween(startHour, hour);
  if (intoNight <= nightLength) return 1;
  const beforeStart = hoursBetween(hour, startHour);
  const afterEnd = hoursBetween(endHour, hour);
  const nearest = Math.min(beforeStart, afterEnd);
  return nearest >= rampHours ? 0 : 1 - nearest / rampHours;
}

/**
 * Needs as the pet feels them at this time of day. At night it feels more tired than its
 * energy says, and everything else feels less pressing; in the day it feels less tired.
 * Only how urgent needs *feel* changes; the real values (shown in the HUD) don't. This is
 * what sends it to bed in the evening, keeps it asleep through the night, and keeps daytime
 * naps for when it's genuinely tired.
 */
export function perceivedNeeds(needs: Needs, ms: number, tuning: Tuning): Needs {
  const night = nightness(ms, tuning);
  const energyShift = -tuning.nightTiredness * night + tuning.dayAlertness * (1 - night);
  const calm = tuning.nightCalm * night;
  return needsFrom((need) => clampNeed(needs[need] + (need === "energy" ? energyShift : calm)));
}

/**
 * How fast each need drains while doing an action, per hour. While asleep everything but
 * energy drains much more slowly: a sleeping pet doesn't get bored or lonely.
 */
export function decayWhileDoing(action: ActionDef, tuning: Tuning): Needs {
  if (!tuning.sleepActionIds.includes(action.id)) return tuning.decayPerHour;
  return needsFrom((need) =>
    need === "energy" ? tuning.decayPerHour[need] : tuning.decayPerHour[need] * tuning.asleepDecay,
  );
}
