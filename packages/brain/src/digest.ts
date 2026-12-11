import { NEED_FEELINGS } from "./describe.ts";
import type { BrainEvent } from "./events.ts";
import type { InteractionKind } from "./interactions.ts";
import { describeMoment, isSleepKey, type Like, type Moment } from "./memory.ts";
import type { NeedName } from "./needs.ts";
import type { Tuning } from "./tuning.ts";
import type { ActionTag } from "./world.ts";

/** Time spent on one action today. */
export interface ActivityTally {
  readonly key: string;
  readonly label: string;
  readonly tags: readonly ActionTag[];
  readonly count: number;
  readonly seconds: number;
}

/** When a need ran low (or out). */
export interface NeedMoment {
  readonly need: NeedName;
  readonly atMs: number;
}

/**
 * The pet's current day, from waking (or birth) until it next goes to sleep: a running tally
 * that becomes the Daily Digest.
 */
export interface Today {
  /** When the day began, on the pet's clock. Null until its first tick. */
  readonly startedMs: number | null;
  /**
   * The day number of the last Daily Digest (0 for a newborn). A sleep only ends the day if
   * it's on a later day than this, so a pet born in the night, or one that wakes before dawn
   * and goes back to sleep, doesn't get two digests for one day.
   */
  readonly previousDay: number;
  readonly activities: readonly ActivityTally[];
  readonly lowNeeds: readonly NeedMoment[];
  readonly emptyNeeds: readonly NeedMoment[];
  readonly visitors: Readonly<Record<InteractionKind, number>>;
}

export function newDay(startedMs: number | null, previousDay = 0): Today {
  return {
    startedMs,
    previousDay,
    activities: [],
    lowNeeds: [],
    emptyNeeds: [],
    visitors: { feed: 0, pet: 0, throwBall: 0 },
  };
}

/** Enough need moments for a digest; more would only repeat themselves. */
const NEED_MOMENT_LIMIT = 20;

/** Adds an event to today's tally. */
export function tally(today: Today, event: BrainEvent): Today {
  switch (event.type) {
    case "finished": {
      const existing = today.activities.find((a) => a.key === event.key);
      const updated: ActivityTally = {
        key: event.key,
        label: event.label,
        tags: event.tags,
        count: (existing?.count ?? 0) + 1,
        seconds: (existing?.seconds ?? 0) + event.durationSeconds,
      };
      return {
        ...today,
        activities: existing
          ? today.activities.map((a) => (a.key === event.key ? updated : a))
          : [...today.activities, updated],
      };
    }
    case "needLow":
      return {
        ...today,
        lowNeeds: [...today.lowNeeds, { need: event.need, atMs: event.atMs }].slice(
          0,
          NEED_MOMENT_LIMIT,
        ),
      };
    case "needEmpty":
      return {
        ...today,
        emptyNeeds: [...today.emptyNeeds, { need: event.need, atMs: event.atMs }].slice(
          0,
          NEED_MOMENT_LIMIT,
        ),
      };
    case "interacted":
      return {
        ...today,
        visitors: { ...today.visitors, [event.kind]: today.visitors[event.kind] + 1 },
      };
    case "decided":
    case "started":
    case "dayEnded":
      return today;
  }
}

/**
 * The facts of one day, gathered by code. With AI off they're written up by `writeDigest`;
 * with AI on (M5) a model may phrase the same facts, and nothing else.
 */
export interface DigestFacts {
  /** Which day of its life this was: 1 is the day it was born. A day lasts until dawn. */
  readonly day: number;
  /** From waking (or the last digest) until falling asleep, on the pet's clock. */
  readonly fromMs: number;
  readonly toMs: number;
  readonly meals: number;
  readonly sleptSeconds: number;
  /** Most time first. */
  readonly activities: readonly { label: string; count: number; seconds: number }[];
  readonly lowNeeds: readonly NeedMoment[];
  readonly emptyNeeds: readonly NeedMoment[];
  readonly visitors: Readonly<Record<InteractionKind, number>>;
  /** The moments it kept in long-term memory. */
  readonly highlights: readonly Moment[];
  readonly favourite: Like | null;
  readonly newFavourite: boolean;
}

const DAY_MS = 24 * 3_600_000;

/**
 * Which day of its life a time on the pet's clock falls in. A day runs dawn to dawn, so a late
 * night still belongs to the day before; the night the pet's born, before its first dawn, is 0.
 */
export function dayNumber(atMs: number, tuning: Tuning): number {
  const dawnMs = tuning.night.endHour * 3_600_000;
  return Math.floor((atMs - dawnMs) / DAY_MS) + 1;
}

export function buildDigest(
  today: Today,
  toMs: number,
  night: { kept: readonly Moment[]; favourite: Like | null; newFavourite: boolean },
  tuning: Tuning,
): DigestFacts {
  const fromMs = today.startedMs ?? toMs;
  const sum = (filter: (a: ActivityTally) => boolean, value: (a: ActivityTally) => number) =>
    today.activities.filter(filter).reduce((total, a) => total + value(a), 0);
  return {
    // Always after the last digest's day, even for a day that ran long without sleep.
    day: Math.max(dayNumber(toMs, tuning), today.previousDay + 1),
    fromMs,
    toMs,
    meals: sum(
      (a) => a.tags.includes("food"),
      (a) => a.count,
    ),
    sleptSeconds: sum(
      (a) => isSleepKey(a.key, tuning),
      (a) => a.seconds,
    ),
    activities: [...today.activities]
      .sort((a, b) => b.seconds - a.seconds)
      .map(({ label, count, seconds }) => ({ label, count, seconds })),
    lowNeeds: today.lowNeeds,
    emptyNeeds: today.emptyNeeds,
    visitors: today.visitors,
    highlights: night.kept,
    favourite: night.favourite,
    newFavourite: night.newFavourite,
  };
}

/** "Wubbo's Daily Digest": always the pet's own name. One comes each night it goes to bed. */
export function digestTitle(petName: string): string {
  return `${petName}'s Daily Digest`;
}

/** "in the morning", from a time on the pet's clock. */
function partOfDay(atMs: number): string {
  const hour = Math.floor((atMs % DAY_MS) / 3_600_000);
  if (hour >= 5 && hour < 12) return "in the morning";
  if (hour >= 12 && hour < 17) return "in the afternoon";
  if (hour >= 17 && hour < 22) return "in the evening";
  return "at night";
}

function times(count: number): string {
  if (count === 1) return "once";
  if (count === 2) return "twice";
  return `${count.toString()} times`;
}

function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes.toString()} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours.toString()}h` : `${hours.toString()}h ${rest.toString()}m`;
}

/** "a, b and c" */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toString()} ${count === 1 ? one : many}`;
}

/** Each need once, with when it first happened: "hungry in the afternoon". */
function needPhrases(moments: readonly NeedMoment[]): string[] {
  const first = new Map<NeedName, number>();
  for (const moment of moments) if (!first.has(moment.need)) first.set(moment.need, moment.atMs);
  return [...first].map(([need, atMs]) => `${NEED_FEELINGS[need]} ${partOfDay(atMs)}`);
}

/**
 * The digest in plain sentences, written by code: the version used when AI is off, and the
 * fallback if an AI write-up fails. It only states facts, so it can never invent anything.
 */
export function writeDigest(facts: DigestFacts, petName: string): string {
  const sentences: string[] = [];

  const ate = facts.meals > 0 ? `ate ${times(facts.meals)}` : "didn't eat";
  const slept = facts.sleptSeconds > 0 ? `slept ${duration(facts.sleptSeconds)}` : "didn't sleep";
  sentences.push(`${petName} ${ate} and ${slept}.`);

  const busiest = facts.activities.slice(0, 3).map((a) => `${a.label} (${duration(a.seconds)})`);
  if (busiest.length > 0) sentences.push(`Spent the most time ${list(busiest)}.`);

  const low = needPhrases(facts.lowNeeds);
  if (low.length > 0) sentences.push(`Got ${list(low)}.`);
  const empty = needPhrases(facts.emptyNeeds);
  if (empty.length > 0) sentences.push(`Was desperately ${list(empty)}!`);

  const { feed, pet, throwBall } = facts.visitors;
  const visits = [
    feed > 0 ? plural(feed, "snack", "snacks") : "",
    pet > 0 ? plural(pet, "pat", "pats") : "",
    throwBall > 0 ? plural(throwBall, "ball throw", "ball throws") : "",
  ].filter(Boolean);
  if (visits.length > 0) sentences.push(`Visitors brought ${list(visits)}.`);

  if (facts.highlights.length > 0) {
    sentences.push(`Will remember: ${facts.highlights.map(describeMoment).join("; ")}.`);
  }
  if (facts.favourite) {
    sentences.push(
      facts.newFavourite
        ? `New favourite thing: ${facts.favourite.label}!`
        : `Favourite thing: still ${facts.favourite.label}.`,
    );
  }
  return sentences.join(" ");
}
