import { clampNeed, needsFrom, type NeedChanges, type Needs } from "./needs.ts";
import type { ActionDef } from "./world.ts";
import type { Tuning } from "./tuning.ts";

/*
 * The pet's clock is milliseconds since 00:00 on its first day (on the server, that's real
 * local time of day). These turn it into time of day, and time of day into how dark it is
 * (`nightness`, for the sky) and how sleepy the pet feels (`sleepiness`, its own hours).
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
 * How sleepy the pet is at this time of day, from 0 (its day) to 1 (its bedtime). It creeps
 * up over `bedtime.rampHours` before bed and stays until it wakes, when it's gone at once:
 * up at dawn, ready for the day. Not the same as dark: it stays up a while after nightfall.
 */
export function sleepiness(ms: number, tuning: Tuning): number {
  const { bedHour, wakeHour, rampHours } = tuning.bedtime;
  const hour = hourOfDay(ms);
  if (hoursBetween(bedHour, hour) < hoursBetween(bedHour, wakeHour)) return 1;
  const beforeBed = hoursBetween(hour, bedHour);
  return beforeBed >= rampHours ? 0 : 1 - beforeBed / rampHours;
}

/**
 * How much the pet holds off napping at this time of day, from 0 (a nap's fine) to 1: none
 * in the day, rising from `bedtime.napsWaneHour` until it gets sleepy, and full through the
 * night, when it should sleep properly. Evenings are when most people visit, so it stays up.
 */
export function napReluctance(ms: number, tuning: Tuning): number {
  const { bedHour, rampHours, napsWaneHour } = tuning.bedtime;
  const sleepy = sleepiness(ms, tuning);
  if (sleepy > 0) return 1;
  const eveningHours = hoursBetween(napsWaneHour, bedHour) - rampHours;
  const intoEvening = hoursBetween(napsWaneHour, hourOfDay(ms));
  return intoEvening < eveningHours ? intoEvening / eveningHours : 0;
}

/** Hours from `ms` until the pet's wake-up time (`bedtime.wakeHour`). */
export function hoursUntilWaking(ms: number, tuning: Tuning): number {
  return hoursBetween(hourOfDay(ms), tuning.bedtime.wakeHour);
}

/** A night's sleep shorter than this isn't worth bedding down for: it naps instead. */
const SHORTEST_NIGHT_HOURS = 0.5;

/**
 * A night's sleep (`sleepActionIds`), as it would be if the pet bedded down now: it lasts
 * until it wakes (`bedtime.wakeHour`), with its effects scaled to match (the world's
 * `action` is a usual night). Null when it's not sleepy, or it's nearly time to get up:
 * there's no going to bed for the night in the afternoon. Other actions are as they are.
 */
export function asBedtime(action: ActionDef, ms: number, tuning: Tuning): ActionDef | null {
  if (!tuning.sleepActionIds.includes(action.id)) return action;
  const hours = hoursBetween(hourOfDay(ms), tuning.bedtime.wakeHour);
  if (sleepiness(ms, tuning) <= 0 || hours < SHORTEST_NIGHT_HOURS) return null;
  // Whole minutes, so the log and the HUD don't show odd seconds.
  const durationSeconds = Math.round(hours * 60) * 60;
  const scale = durationSeconds / action.durationSeconds;
  const effects: NeedChanges = Object.fromEntries(
    Object.entries(action.effects).map(([need, change]) => [need, change * scale]),
  );
  return { ...action, durationSeconds, effects };
}

/**
 * Needs as the pet feels them at this time of day. At bedtime it feels more tired than its
 * energy says, and everything else feels less pressing; in the day it feels less tired.
 * Only how urgent needs *feel* changes; the real values (shown in the HUD) don't. This is
 * what sends it to bed in the evening, keeps it asleep through the night, and keeps daytime
 * naps for when it's genuinely tired.
 */
export function perceivedNeeds(needs: Needs, ms: number, tuning: Tuning): Needs {
  const night = sleepiness(ms, tuning);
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
