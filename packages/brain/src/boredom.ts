import type { Point } from "./planet.ts";
import type { Tuning } from "./tuning.ts";
import { activityOf } from "./world.ts";

/** Something the pet chose to do, for working out how bored of it it is. */
export interface RecentAction {
  /** From `actionKey()`, e.g. `"ball.play"`. */
  readonly key: string;
  readonly atMs: number;
  /** How long it takes, so an hour of chatting counts for more than a five-minute sit. */
  readonly seconds: number;
  /** Where it was done, so the pet knows where it's been lately (and can go somewhere new). */
  readonly at?: Point | undefined;
}

/**
 * How bored the pet is of an action: each hour recently spent on it adds `boredomPerHour`,
 * fading by half every `boredomHalfLifeSeconds`. An hour of sitting gets dull; a six-minute
 * meal five hours after the last one doesn't. Measuring time rather than counting choices
 * means long activities wear off as fast as short ones.
 *
 * It's the activity that gets dull, wherever it's done: an afternoon of looking round
 * cottages is just as dull in the next cottage along.
 */
export function boredomFor(
  recent: readonly RecentAction[],
  key: string,
  nowMs: number,
  tuning: Tuning,
): number {
  let boredom = 0;
  for (const entry of recent) {
    if (activityOf(entry.key) !== activityOf(key)) continue;
    const ageSeconds = Math.max(0, (nowMs - entry.atMs) / 1000);
    const hours = entry.seconds / 3600;
    boredom += tuning.boredomPerHour * hours * 0.5 ** (ageSeconds / tuning.boredomHalfLifeSeconds);
  }
  return boredom;
}

/** Adds a choice to the history and drops the ones too old to matter. */
export function rememberChoice(
  recent: readonly RecentAction[],
  choice: RecentAction,
  tuning: Tuning,
): RecentAction[] {
  const oldest = choice.atMs - tuning.boredomWindowSeconds * 1000;
  return [...recent.filter((entry) => entry.atMs >= oldest), choice];
}
