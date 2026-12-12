import { NEED_FEELINGS } from "./describe.ts";
import type { BrainEvent } from "./events.ts";
import type { Decision } from "./scoring.ts";
import type { Tuning } from "./tuning.ts";
import { activityOf } from "./world.ts";

/** What kind of thing a moment was about. */
export type MomentKind = "activity" | "visitor" | "needLow" | "needEmpty";

/** Something the pet remembers: what happened and how it felt about it. */
export interface Moment {
  readonly atMs: number;
  readonly kind: MomentKind;
  /** The action it was about (from `actionKey()`), or null for things like a visitor's pat. */
  readonly key: string | null;
  /** What it was, e.g. `"playing with the ball"` or `"got a pat"`. */
  readonly label: string;
  /** How it felt: -1 (awful) to 1 (wonderful). How strongly is the size. */
  readonly feeling: number;
}

/**
 * How much the pet likes an activity, wherever it does it: -1 (can't stand it) to 1 (its
 * favourite thing).
 */
export interface Like {
  /** The activity (`activityOf` an action key): `"play"`, `"explore"`. */
  readonly key: string;
  readonly label: string;
  readonly like: number;
}

export interface Memory {
  /** Notable moments since it last slept, oldest first. Sorted through at bedtime. */
  readonly shortTerm: readonly Moment[];
  /** The moments that stood out enough to keep, oldest first. */
  readonly longTerm: readonly Moment[];
  /** What it has come to like or dislike, most liked first. */
  readonly likes: readonly Like[];
}

export const EMPTY_MEMORY: Memory = { shortTerm: [], longTerm: [], likes: [] };

const clamp = (value: number) => Math.min(1, Math.max(-1, value));

/** Whether an action key (e.g. `"bed.sleep"`) is a night's sleep. */
export function isSleepKey(key: string, tuning: Tuning): boolean {
  return tuning.sleepActionIds.some((id) => key === id || key.endsWith(`.${id}`));
}

/** How much the pet likes this action (by its activity), 0 if it has no opinion yet. */
export function likeOf(memory: Memory, key: string): number {
  const activity = activityOf(key);
  return memory.likes.find((like) => like.key === activity)?.like ?? 0;
}

/** Its favourite thing, if it likes anything enough to call it that. */
export function favourite(memory: Memory, tuning: Tuning): Like | null {
  const [top] = memory.likes;
  return top && top.like >= tuning.favouriteAt ? top : null;
}

/**
 * How doing an action felt, judged from the decision that started it: relief from fixing a
 * need that was pressing, plus the fun of something it enjoys. Two scales, because relief
 * from a desperate need is worth far more score than enjoyment, but a pet should remember a
 * lovely game as fondly as a meal. Boredom is left out: it steers choices in the moment, but
 * being a bit bored of sitting shouldn't turn into a lasting dislike of it.
 */
export function feelingAbout(decision: Decision | null, tuning: Tuning): number {
  if (!decision) return 0;
  const { breakdown } = decision;
  const relief = (breakdown.benefit * breakdown.personality) / tuning.reliefForFullFeeling;
  const joy = breakdown.enjoyment / tuning.enjoyment;
  return clamp(relief + joy);
}

/** The moment an event is worth remembering as, or null if it isn't one. */
export function momentFor(event: BrainEvent, tuning: Tuning): Moment | null {
  switch (event.type) {
    case "finished":
      return Math.abs(event.feeling) >= tuning.minFeeling
        ? {
            atMs: event.atMs,
            kind: "activity",
            key: event.key,
            label: event.label,
            feeling: event.feeling,
          }
        : null;
    case "interacted":
      return {
        atMs: event.atMs,
        kind: "visitor",
        key: null,
        label: event.label,
        feeling: tuning.visitorFeeling,
      };
    case "needLow":
      return {
        atMs: event.atMs,
        kind: "needLow",
        key: null,
        label: `felt ${NEED_FEELINGS[event.need]}`,
        feeling: -0.3,
      };
    case "needEmpty":
      return {
        atMs: event.atMs,
        kind: "needEmpty",
        key: null,
        label: `was desperately ${NEED_FEELINGS[event.need]}`,
        feeling: -0.8,
      };
    case "heard":
      // Kind words are a lovely visit to remember; wishes and questions aren't moments.
      return event.shape === "compliment"
        ? {
            atMs: event.atMs,
            kind: "visitor",
            key: null,
            label: "was told something nice",
            feeling: tuning.visitorFeeling,
          }
        : null;
    case "decided":
    case "started":
    case "arrived":
    case "noticed":
    case "wishGranted":
    case "dayEnded":
      return null;
  }
}

/** Adds a moment to short-term memory. When full, the faintest moment is forgotten. */
export function remember(memory: Memory, moment: Moment, tuning: Tuning): Memory {
  let shortTerm = [...memory.shortTerm, moment];
  if (shortTerm.length > tuning.shortTermLimit) {
    let faintest = 0;
    shortTerm.forEach((m, i) => {
      const current = shortTerm[faintest];
      if (current && Math.abs(m.feeling) < Math.abs(current.feeling)) faintest = i;
    });
    shortTerm = shortTerm.filter((_, i) => i !== faintest);
  }
  return { ...memory, shortTerm };
}

/** A short description of a moment, to follow the pet's name: "loved playing with the ball". */
export function describeMoment(moment: Moment): string {
  if (moment.kind !== "activity") return moment.label;
  if (moment.feeling >= 0.6) return `loved ${moment.label}`;
  if (moment.feeling > 0) return `enjoyed ${moment.label}`;
  if (moment.feeling <= -0.6) return `hated ${moment.label}`;
  return `didn't enjoy ${moment.label}`;
}

export interface Consolidation {
  readonly memory: Memory;
  /** The moments kept in long-term memory tonight. */
  readonly kept: readonly Moment[];
  readonly favourite: Like | null;
  /** True when tonight it has a new favourite thing. */
  readonly newFavourite: boolean;
}

/**
 * What sleep does with the day's memories:
 * - keeps the few that stand out (salience = how strongly it felt × how new it was) and
 *   forgets the rest,
 * - moves how much it likes each thing it did part of the way towards how that felt today
 *   (on average), so a favourite builds up over days rather than in one afternoon,
 * - lets likes for things it didn't do fade a little, so tastes can change.
 */
export function consolidate(memory: Memory, tuning: Tuning): Consolidation {
  const before = favourite(memory, tuning);

  /** A kind of moment it already remembers several of is less remarkable. */
  const novelty = (moment: Moment) => {
    const similar = memory.longTerm.filter(
      (m) =>
        m.kind === moment.kind &&
        m.key === moment.key &&
        m.label === moment.label &&
        Math.sign(m.feeling) === Math.sign(moment.feeling),
    ).length;
    return 1 / (1 + similar);
  };
  const sameKind = (a: Moment, b: Moment) =>
    a.kind === b.kind && a.label === b.label && Math.sign(a.feeling) === Math.sign(b.feeling);
  const kept: Moment[] = [];
  const candidates = memory.shortTerm
    .map((moment) => ({ moment, salience: Math.abs(moment.feeling) * novelty(moment) }))
    .filter((scored) => scored.salience >= tuning.minSalience)
    .sort((a, b) => b.salience - a.salience);
  for (const { moment } of candidates) {
    // One of each kind of moment a night: three lovely naps make one memory.
    if (kept.length < tuning.keepPerNight && !kept.some((k) => sameKind(k, moment))) {
      kept.push(moment);
    }
  }
  kept.sort((a, b) => a.atMs - b.atMs);

  // How each activity felt today, on average, wherever it was done (the latest wording names
  // it). Map ≈ Dictionary<TKey, TValue>.
  const today = new Map<string, { label: string; total: number; count: number }>();
  for (const moment of memory.shortTerm) {
    if (moment.kind !== "activity" || moment.key === null) continue;
    // A night's sleep is a need, not a pastime: it never becomes a favourite.
    if (isSleepKey(moment.key, tuning)) continue;
    const activity = activityOf(moment.key);
    const sum = today.get(activity) ?? { label: moment.label, total: 0, count: 0 };
    today.set(activity, {
      label: moment.label,
      total: sum.total + moment.feeling,
      count: sum.count + 1,
    });
  }
  const likes = new Map(memory.likes.map((like) => [like.key, like]));
  for (const like of likes.values()) {
    if (!today.has(like.key))
      likes.set(like.key, { ...like, like: like.like * tuning.likeRetention });
  }
  for (const [key, felt] of today) {
    const current = likes.get(key)?.like ?? 0;
    const average = felt.total / felt.count;
    likes.set(key, {
      key,
      label: felt.label,
      like: clamp(current + tuning.likeLearningRate * (average - current)),
    });
  }
  const faded = [...likes.values()]
    .filter((like) => Math.abs(like.like) >= 0.01)
    .sort((a, b) => b.like - a.like);

  const next: Memory = {
    shortTerm: [],
    longTerm: [...memory.longTerm, ...kept].slice(-tuning.longTermLimit),
    likes: faded,
  };
  const after = favourite(next, tuning);
  return {
    memory: next,
    kept,
    favourite: after,
    newFavourite: after !== null && after.key !== before?.key,
  };
}
