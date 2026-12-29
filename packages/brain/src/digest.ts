import type { Biome } from "./biomes.ts";
import { EXPLORABLE_BIOMES } from "./biomes.ts";
import type { BrainEvent } from "./events.ts";
import type { InteractionKind } from "./interactions.ts";
import { isSleepKey, type Like, type Moment } from "./memory.ts";
import type { NeedName } from "./needs.ts";
import type { Opinion } from "./hear.ts";
import type { Lifetime, Travels } from "./pet.ts";
import { checkSaid, wishText } from "./words.ts";
import type { Tuning } from "./tuning.ts";
import { activityOf, type ActionTag } from "./world.ts";
import type { Falling } from "./weather.ts";

/** Time spent on one action today. */
export interface ActivityTally {
  readonly key: string;
  readonly label: string;
  readonly tags: readonly ActionTag[];
  readonly count: number;
  readonly seconds: number;
}

/** Something it did because of the weather, or that the weather couldn't spoil. */
export interface WeatherMoment {
  readonly falling: Exclude<Falling, "none">;
  readonly label: string;
}

/** What visitors said today with the sentence builder, tallied. */
export interface HeardToday {
  /** Wishes and things to remove: what it's about, how many asked, what the pet thinks. */
  readonly wishes: readonly {
    readonly about: string;
    readonly remove: boolean;
    readonly count: number;
    readonly opinion: Opinion | null;
  }[];
  /** How many times it was told something nice. */
  readonly kindWords: number;
  /** Questions it was asked, how often, and its answer. */
  readonly questions: readonly {
    readonly sentence: string;
    readonly answer: string;
    readonly count: number;
  }[];
}

const NOTHING_HEARD: HeardToday = { wishes: [], kindWords: 0, questions: [] };
/** Enough different wishes and questions for a digest. */
const HEARD_LIMIT = 30;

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
  /** Completed activities only, so a long action split over many ticks counts once. */
  readonly biomeSeconds: Readonly<Partial<Record<Biome, number>>>;
  readonly lowNeeds: readonly NeedMoment[];
  readonly emptyNeeds: readonly NeedMoment[];
  readonly visitors: Readonly<Record<InteractionKind, number>>;
  /** How far it has walked today, metres. */
  readonly metres: number;
  /** The biomes it reached today, in order (not counting where the day began). */
  readonly places: readonly Biome[];
  /** The biomes it saw today for the first time ever. */
  readonly firsts: readonly Biome[];
  /** What it did in the rain or snow, sheltered or not minding it (each once). */
  readonly weather: readonly WeatherMoment[];
  /** What visitors said to it. */
  readonly heard: HeardToday;
  /** New things it spotted in an updated world. */
  readonly spotted: readonly string[];
  /** Wishes that came true today, and how many asked for each. */
  readonly granted: readonly { readonly about: string; readonly count: number }[];
}

export function newDay(startedMs: number | null, previousDay = 0): Today {
  return {
    startedMs,
    previousDay,
    activities: [],
    biomeSeconds: {},
    lowNeeds: [],
    emptyNeeds: [],
    visitors: { feed: 0, pet: 0, throwBall: 0 },
    metres: 0,
    places: [],
    firsts: [],
    weather: [],
    heard: NOTHING_HEARD,
    spotted: [],
    granted: [],
  };
}

/** Adds something a visitor said to the day's tally. */
function tallyHeard(heard: HeardToday, event: Extract<BrainEvent, { type: "heard" }>): HeardToday {
  if (event.alreadyHere) return heard;
  const sentence = checkSaid(event);
  if ("error" in sentence) return heard;
  const { purpose } = sentence.shape;
  if (purpose === "compliment") return { ...heard, kindWords: heard.kindWords + 1 };
  if (purpose === "question") {
    const known = heard.questions.find((q) => q.sentence === event.sentence);
    const questions = known
      ? heard.questions.map((q) =>
          q === known ? { ...q, count: q.count + 1, answer: event.reply } : q,
        )
      : [...heard.questions, { sentence: event.sentence, answer: event.reply, count: 1 }];
    return { ...heard, questions: questions.slice(0, HEARD_LIMIT) };
  }
  const about = wishText(sentence);
  const remove = purpose === "remove";
  const known = heard.wishes.find((w) => w.about === about && w.remove === remove);
  const wishes = known
    ? heard.wishes.map((w) =>
        w === known ? { ...w, count: w.count + 1, opinion: event.opinion } : w,
      )
    : [...heard.wishes, { about, remove, count: 1, opinion: event.opinion }];
  return { ...heard, wishes: wishes.slice(0, HEARD_LIMIT) };
}

/** Enough weather moments for a digest. */
const WEATHER_MOMENT_LIMIT = 4;
/** Enough places for a digest's journey. */
const PLACES_LIMIT = 12;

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
        biomeSeconds: event.biome
          ? {
              ...today.biomeSeconds,
              [event.biome]: (today.biomeSeconds[event.biome] ?? 0) + event.durationSeconds,
            }
          : today.biomeSeconds,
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
    case "arrived":
      return {
        ...today,
        places:
          today.places.at(-1) === event.biome
            ? today.places
            : [...today.places, event.biome].slice(0, PLACES_LIMIT),
        firsts:
          event.first && !today.firsts.includes(event.biome)
            ? [...today.firsts, event.biome]
            : today.firsts,
      };
    case "decided": {
      // Out in the rain or snow, doing something it wasn't put off by: under shelter (the
      // weather counts for it), or right there in it, a game or an umbrella the weather doesn't
      // spoil. (Not setting off somewhere dry: the weather doesn't count against that either.)
      const { falling, label, breakdown } = event.decision;
      if (falling === "none") return today;
      const sheltered = breakdown.weather < 0;
      const undeterred = breakdown.weather === 0 && breakdown.travelSeconds === 0;
      if (!sheltered && !undeterred) return today;
      if (today.weather.some((w) => w.label === label)) return today;
      if (today.weather.length >= WEATHER_MOMENT_LIMIT) return today;
      return { ...today, weather: [...today.weather, { falling, label }] };
    }
    case "heard":
      return { ...today, heard: tallyHeard(today.heard, event) };
    case "wishGranted":
      return {
        ...today,
        granted: [...today.granted, { about: event.about, count: event.count }],
      };
    case "noticed":
      return {
        ...today,
        spotted: [...today.spotted, ...event.things.filter((t) => !today.spotted.includes(t))],
      };
    case "started":
    case "dayEnded":
      return today;
  }
}

/**
 * The facts of one day, gathered by code and written up by `writeDigest`.
 */
export interface DigestFacts {
  /** Visible changes and what caused them, recorded at bedtime. */
  readonly changes: readonly string[];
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
  /** How far it walked today, metres. */
  readonly metres: number;
  /** The biomes it reached today, in order, and the ones it saw for the first time ever. */
  readonly places: readonly Biome[];
  readonly firsts: readonly Biome[];
  /** What it did in the rain or snow. */
  readonly weather: readonly WeatherMoment[];
  /** Activities it did today for the first time in its life. */
  readonly tried: readonly string[];
  /** Activities it rarely does: `count` is how many times ever, including today. */
  readonly rare: readonly { readonly label: string; readonly count: number }[];
  /** Activities it made up its mind about today: came to like, or found it doesn't. */
  readonly opinions: readonly { readonly label: string; readonly likes: boolean }[];
  /** The biome it misses most, and for how many whole days (null: it's never been). */
  readonly longing: { readonly biome: Biome; readonly days: number | null } | null;
  /** Lifetime totals it passed today. */
  readonly milestones: readonly Milestone[];
  /** The wish and the removal visitors asked for most today, if any. */
  readonly mostWanted: WantedToday | null;
  readonly leastWanted: WantedToday | null;
  /** How many times it was told something nice today. */
  readonly kindWords: number;
  /** The question it was asked most today, and its answer. */
  readonly topQuestion: { readonly sentence: string; readonly answer: string } | null;
  /** New things it spotted today, after an update: "the castle". */
  readonly spotted: readonly string[];
  /** Wishes that came true today, and how many asked for each. */
  readonly granted: readonly { readonly about: string; readonly count: number }[];
}

/** A wish (or a removal) from today: what it's about, how many asked, what the pet thinks. */
export interface WantedToday {
  readonly about: string;
  readonly count: number;
  readonly opinion: Opinion | null;
}

/** A lifetime total worth celebrating. */
export type Milestone =
  | { readonly kind: "walked"; readonly km: number }
  | { readonly kind: "activity"; readonly label: string; readonly count: number };

/** What the night adds to the day's facts: its life so far, before today, and after. */
export interface DigestContext {
  readonly changes?: readonly string[];
  /** Lifetime totals before today. */
  readonly lifetime: Lifetime;
  /** How much it liked each activity before tonight, and after. */
  readonly likesBefore: readonly Like[];
  readonly likesAfter: readonly Like[];
  /** Where it has been, at bedtime. */
  readonly travels: Travels;
}

const NO_CONTEXT: DigestContext = {
  lifetime: { metres: 0, activities: {} },
  likesBefore: [],
  likesAfter: [],
  travels: { biome: null, arrivedMs: 0, lastSeen: {} },
};

const DAY_MS = 24 * 3_600_000;

/** Done fewer times than this in its life, an activity is still a treat worth mentioning. */
const RARE_BELOW = 5;
/** A like this strong (or a dislike this strong) means it has made up its mind. */
const OPINION_LIKES = 0.15;
const OPINION_DISLIKES = -0.1;
/** Missed for this many whole days, a biome is worth longing for. */
const LONGING_DAYS = 2;
/** Which biomes it's most curious about, if it's never been to several. */
const LONGED_FOR_FIRST: readonly Biome[] = ["desert", "snow", "beach", "forest", "town"];
/** Walking milestones, kilometres; then every 100 km. */
const WALKED_KM = [1, 5, 10, 25, 50, 100];
/** Activity milestones, times done (it explores dozens of times a day, so they start high). */
const ACTIVITY_COUNTS = [50, 100, 250, 500, 1000, 2500];

/** The most-asked of today's wishes (the first asked, if tied), or null. */
function mostAsked(wishes: HeardToday["wishes"]): WantedToday | null {
  const top = [...wishes].sort((a, b) => b.count - a.count)[0];
  return top ? { about: top.about, count: top.count, opinion: top.opinion } : null;
}

/** The totals after a day: today's distance and activities added to the life before it. */
export function addDay(lifetime: Lifetime, today: Today): Lifetime {
  const activities = { ...lifetime.activities };
  for (const done of today.activities) {
    const key = activityOf(done.key);
    activities[key] = { count: (activities[key]?.count ?? 0) + done.count, label: done.label };
  }
  return { metres: lifetime.metres + today.metres, activities };
}

/** The walking milestone passed going from `before` to `after` metres, if any. */
function walkedMilestone(before: number, after: number): Milestone | null {
  const marks = [...WALKED_KM];
  for (let km = 200; km <= after / 1000; km += 100) marks.push(km);
  const passed = marks.filter((km) => before < km * 1000 && after >= km * 1000);
  const km = passed.at(-1);
  return km === undefined ? null : { kind: "walked", km };
}

/** The biome it misses most at bedtime, if it misses one enough to long for it. */
function longingFor(travels: Travels, atMs: number): DigestFacts["longing"] {
  const choices = LONGED_FOR_FIRST.filter(
    (biome) => EXPLORABLE_BIOMES.includes(biome) && biome !== travels.biome,
  );
  const never = choices.find((biome) => travels.lastSeen[biome] === undefined);
  // Curious about somewhere it's never been, once it has seen somewhere besides home.
  if (never && Object.keys(travels.lastSeen).length > 1) return { biome: never, days: null };
  const seen = choices
    .filter((biome) => travels.lastSeen[biome] !== undefined)
    .map((biome) => ({
      biome,
      days: Math.floor((atMs - (travels.lastSeen[biome] ?? atMs)) / DAY_MS),
    }))
    .sort((a, b) => b.days - a.days);
  const most = seen[0];
  return most && most.days >= LONGING_DAYS ? most : null;
}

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
  context: DigestContext = NO_CONTEXT,
): DigestFacts {
  const fromMs = today.startedMs ?? toMs;
  const after = addDay(context.lifetime, today);
  const timesBefore = (key: string) => context.lifetime.activities[activityOf(key)]?.count ?? 0;
  const timesAfter = (key: string) => after.activities[activityOf(key)]?.count ?? 0;
  // Each activity once, wherever it was done (ten cottages are one "having a look around").
  const doneToday = [
    ...new Map(today.activities.map((a) => [activityOf(a.key), a] as const)).values(),
  ].filter((a) => !isSleepKey(a.key, tuning));
  const likeOf = (likes: readonly Like[], key: string) =>
    likes.find((l) => l.key === key)?.like ?? 0;
  const opinions = context.likesAfter.flatMap((like) => {
    const before = likeOf(context.likesBefore, like.key);
    // The favourite has a line of its own.
    if (night.favourite?.key === like.key) return [];
    if (before < OPINION_LIKES && like.like >= OPINION_LIKES)
      return [{ label: like.label, likes: true }];
    if (before > OPINION_DISLIKES && like.like <= OPINION_DISLIKES)
      return [{ label: like.label, likes: false }];
    return [];
  });
  const walked = walkedMilestone(context.lifetime.metres, after.metres);
  const activityMilestones = doneToday.flatMap((a): Milestone[] => {
    const passed = ACTIVITY_COUNTS.filter((n) => timesBefore(a.key) < n && timesAfter(a.key) >= n);
    const count = passed.at(-1);
    return count === undefined ? [] : [{ kind: "activity", label: a.label, count }];
  });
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
    metres: Math.round(today.metres),
    places: today.places,
    firsts: today.firsts,
    weather: today.weather,
    // Not on its first day, when everything is new.
    tried:
      Object.keys(context.lifetime.activities).length === 0
        ? []
        : doneToday.filter((a) => timesBefore(a.key) === 0).map((a) => a.label),
    rare: doneToday
      .filter((a) => timesBefore(a.key) > 0 && timesAfter(a.key) < RARE_BELOW)
      .map((a) => ({ label: a.label, count: timesAfter(a.key) })),
    opinions,
    longing: longingFor(context.travels, toMs),
    // The walk, and the biggest activity milestone: one of each a day at most.
    spotted: today.spotted,
    granted: today.granted,
    changes: context.changes ?? [],
    mostWanted: mostAsked(today.heard.wishes.filter((w) => !w.remove)),
    leastWanted: mostAsked(today.heard.wishes.filter((w) => w.remove)),
    kindWords: today.heard.kindWords,
    topQuestion: (() => {
      const top = [...today.heard.questions].sort((a, b) => b.count - a.count)[0];
      return top ? { sentence: top.sentence, answer: top.answer } : null;
    })(),
    milestones: [
      ...(walked ? [walked] : []),
      ...activityMilestones
        .sort(
          (a, b) => (b.kind === "activity" ? b.count : 0) - (a.kind === "activity" ? a.count : 0),
        )
        .slice(0, 1),
    ],
  };
}

/** "Wubbo's Daily Digest": always the pet's own name. One comes each night it goes to bed. */
export function digestTitle(petName: string): string {
  return `${petName}'s Daily Digest`;
}
