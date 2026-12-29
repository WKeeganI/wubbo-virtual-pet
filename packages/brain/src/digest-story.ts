import { BIOME_NAMES, IN_BIOME, type Biome } from "./biomes.ts";
import { NEED_FEELINGS } from "./describe.ts";
import type { DigestFacts, Milestone, NeedMoment } from "./digest.ts";
import { describeMoment } from "./memory.ts";
import type { NeedName } from "./needs.ts";

/*
 * The Daily Digest as a short read: a headline for the day, then its most notable lines, each
 * with an emoji, and the full numbers for anyone curious. Written by code from the day's facts,
 * so it only ever says what happened. Each kind of line has a few phrasings; which one is used
 * depends on the day, so a digest always reads the same but the next day's reads differently.
 */

export interface DigestLine {
  readonly emoji: string;
  readonly text: string;
}

export interface DigestStory {
  /** "A rainy day of exploring". */
  readonly headline: string;
  /** The most notable things, most notable first, ending with what it ate and how it slept. */
  readonly lines: readonly DigestLine[];
  /** The full numbers, for a "more" toggle. */
  readonly details: readonly string[];
}

/** How many lines a digest shows, the closing line about meals and sleep included. */
const MOST_LINES = 7;
/** Days of its life worth a celebration (and every hundredth). */
const DAY_MILESTONES = [7, 30, 50, 365];
/** Walked this far, a day was a busy one, metres. */
const BUSY_METRES = 1500;
/** Visitors this many times in a day: a sociable one. */
const MANY_VISITS = 5;
/** Resting (not counting the night's sleep) more than this share of the day: a lazy one. */
const LAZY_SHARE = 0.45;

const DAY_MS = 24 * 3_600_000;

/** One of `options`, chosen by the day and `salt`: the same each time for the same day. */
function pick<T>(options: readonly T[], day: number, salt: number): T {
  // Math.imul multiplies as 32-bit integers (like C#'s unchecked int maths), for a quick mix.
  const mixed = (Math.imul(day + 1, 2654435761) ^ Math.imul(salt + 7, 40503)) >>> 0;
  const option = options[mixed % options.length];
  if (option === undefined) throw new Error("pick needs at least one option");
  return option;
}

/** "a, b and c" */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}

function times(count: number): string {
  if (count === 1) return "once";
  if (count === 2) return "twice";
  return `${count.toString()} times`;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toString()} ${count === 1 ? one : many}`;
}

/** 1 → "1st", 22 → "22nd", 13 → "13th". */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n.toString()}th`;
  const ones = n % 10;
  const suffix = ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th";
  return `${n.toString()}${suffix}`;
}

function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes.toString()} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours.toString()}h` : `${hours.toString()}h ${rest.toString()}m`;
}

/** "2.4 km", or "800 m" under a kilometre. */
function distance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres).toString()} m`;
}

/** "in the morning", from a time on the pet's clock. */
function partOfDay(atMs: number): string {
  const hour = Math.floor((((atMs % DAY_MS) + DAY_MS) % DAY_MS) / 3_600_000);
  if (hour >= 5 && hour < 12) return "in the morning";
  if (hour >= 12 && hour < 17) return "in the afternoon";
  if (hour >= 17 && hour < 22) return "in the evening";
  return "at night";
}

/** Each need once, with when it first happened: "hungry in the afternoon". */
function needPhrases(moments: readonly NeedMoment[]): string[] {
  const first = new Map<NeedName, number>();
  for (const moment of moments) if (!first.has(moment.need)) first.set(moment.need, moment.atMs);
  return [...first].map(([need, atMs]) => `${NEED_FEELINGS[need]} ${partOfDay(atMs)}`);
}

const names = (biomes: readonly Biome[]) => biomes.map((b) => BIOME_NAMES[b]);

/** How many places a journey names: more reads like a list. */
const JOURNEY_PLACES = 4;

/**
 * "through the forest to the beach", "to the desert": each place once, in the order it first
 * got there (it crosses the edges of biomes back and forth all day).
 */
function journey(places: readonly Biome[]): string {
  const once = [...new Set(places)].slice(0, JOURNEY_PLACES);
  const [last, ...before] = names(once).reverse();
  if (last === undefined) return "";
  return before.length === 0 ? `to ${last}` : `through ${list(before.reverse())} to ${last}`;
}

function isDayMilestone(day: number): boolean {
  return day > 0 && (DAY_MILESTONES.includes(day) || day % 100 === 0);
}

function visitCount(facts: DigestFacts): number {
  return Object.values(facts.visitors).reduce((sum, n) => sum + n, 0);
}

/** What kind of day it was, for the headline. */
function headline(facts: DigestFacts): string {
  const { day } = facts;
  if (isDayMilestone(day)) return `A big day: day ${day.toString()}!`;
  if (facts.emptyNeeds.length > 0) return pick(["A tough day", "A rough old day"], day, 1);

  const restSeconds = facts.activities
    .filter((a) => /nap|sitting|curled up/.test(a.label))
    .reduce((sum, a) => sum + a.seconds, 0);
  const awakeSeconds = Math.max(1, facts.toMs - facts.fromMs - facts.sleptSeconds * 1000) / 1000;

  const [adjectives, rest] =
    facts.firsts.length > 0
      ? [["big", "exciting"], "of firsts"]
      : facts.places.length >= 3 || facts.metres >= BUSY_METRES
        ? [["busy", "adventurous"], "of exploring"]
        : facts.tried.length > 0
          ? [["curious", "fresh"], "of trying new things"]
          : visitCount(facts) >= MANY_VISITS
            ? [["sociable", "happy"], "full of visitors"]
            : restSeconds / awakeSeconds > LAZY_SHARE
              ? [["lazy", "cosy"], "of taking it easy"]
              : [["quiet", "gentle", "peaceful"], ""];
  // The weather, if it rained or snowed on it, says more than anything else.
  const snowed = facts.weather.some((w) => w.falling === "snow");
  const rained = facts.weather.some((w) => w.falling === "rain");
  const adjective = snowed ? "snowy" : rained ? "rainy" : pick(adjectives, day, 2);
  const article = /^[aeiou]/.test(adjective) ? "An" : "A";
  return `${article} ${adjective} day${rest ? ` ${rest}` : ""}`;
}

function milestoneLine(milestone: Milestone): DigestLine {
  return milestone.kind === "walked"
    ? { emoji: "🥾", text: `Passed ${milestone.km.toString()} km walked in its life!` }
    : { emoji: "🏅", text: `Its ${ordinal(milestone.count)} time ${milestone.label}!` };
}

/** The day's facts as a headline, its most notable lines, and the full numbers. */
export function digestStory(facts: DigestFacts, petName: string): DigestStory {
  const { day } = facts;
  const notable: DigestLine[] = [];

  if (facts.changes.length) {
    notable.push({ emoji: "🌱", text: facts.changes.join(" ") });
  }
  if (isDayMilestone(day)) {
    notable.push({
      emoji: "🎂",
      text: `Day ${day.toString()}! ${petName} has been roaming the planet for ${plural(day, "day", "days")}.`,
    });
  }
  notable.push(...facts.milestones.map(milestoneLine));
  for (const wish of facts.granted) {
    notable.push({
      emoji: "🎉",
      text: `A wish came true: ${wish.about}! Thanks to the ${plural(wish.count, "visitor", "visitors")} who asked.`,
    });
  }
  if (facts.spotted.length > 0) {
    notable.push({ emoji: "🆕", text: `Spotted something new: ${list(facts.spotted)}!` });
  }
  if (facts.firsts.length > 0) {
    const places = list(names(facts.firsts));
    const footsteps = list(facts.firsts.map((b) => IN_BIOME[b]));
    notable.push({
      emoji: "✨",
      text: pick(
        [`Saw ${places} for the first time!`, `Set foot ${footsteps} for the very first time!`],
        day,
        3,
      ),
    });
  }
  if (facts.tried.length > 0) {
    // Two at most: a long list of firsts reads like a shopping list.
    const tried = facts.tried.length > 2 ? [...facts.tried.slice(0, 2), "more"] : facts.tried;
    notable.push({ emoji: "🆕", text: `Tried ${list(tried)} for the first time.` });
  }
  if (facts.favourite && facts.newFavourite) {
    notable.push({ emoji: "❤️", text: `New favourite thing: ${facts.favourite.label}!` });
  }
  const liked = facts.opinions.filter((o) => o.likes).map((o) => o.label);
  const disliked = facts.opinions.filter((o) => !o.likes).map((o) => o.label);
  if (liked.length > 0) {
    notable.push({
      emoji: "👍",
      text: pick(
        [`Has really taken to ${list(liked)}.`, `Is getting quite fond of ${list(liked)}.`],
        day,
        4,
      ),
    });
  }
  if (disliked.length > 0) {
    notable.push({ emoji: "🤔", text: `Turns out it doesn't love ${list(disliked)} much.` });
  }
  // What visitors said today.
  if (facts.mostWanted) {
    const { about, count, opinion } = facts.mostWanted;
    const feeling =
      opinion === "loves"
        ? `${petName} loves the idea!`
        : opinion === "likes"
          ? `${petName} likes the sound of it.`
          : opinion === "notKeen"
            ? `${petName} isn't keen.`
            : opinion === "curious"
              ? `${petName} is curious.`
              : `${petName} isn't sure.`;
    notable.push({
      emoji: "🌟",
      text: `Most wanted today: ${about} (${plural(count, "visitor", "visitors")} asked). ${feeling}`,
    });
  }
  if (facts.leastWanted) {
    const { about, count, opinion } = facts.leastWanted;
    const feeling =
      opinion === "loves"
        ? ` ${petName} secretly loves it!`
        : opinion === "notKeen"
          ? ` ${petName} agrees.`
          : opinion === "meh" || opinion === "likes"
            ? ` ${petName} doesn't mind it.`
            : "";
    notable.push({
      emoji: "🙅",
      text: `Least wanted: ${about} (${plural(count, "visitor", "visitors")} would rather not).${feeling}`,
    });
  }
  if (facts.kindWords > 0) {
    notable.push({
      emoji: "💚",
      text:
        facts.kindWords === 1
          ? `A visitor said something kind. ${petName} hasn't stopped smiling.`
          : `${facts.kindWords.toString()} visitors said kind things. ${petName} is walking a little taller.`,
    });
  }
  if (facts.topQuestion) {
    notable.push({
      emoji: "❓",
      text: `Asked most: “${facts.topQuestion.sentence}” ${facts.topQuestion.answer}`,
    });
  }
  const treat = facts.rare[0];
  if (treat) {
    notable.push({
      emoji: "⭐",
      text: `A treat: ${treat.label} (only the ${ordinal(treat.count)} time ever).`,
    });
  }
  if (facts.places.length > 0) {
    notable.push({
      emoji: "🗺️",
      text: pick(
        [
          `Walked ${distance(facts.metres)}, ${journey(facts.places)}.`,
          `Covered ${distance(facts.metres)} on its travels, ${journey(facts.places)}.`,
        ],
        day,
        5,
      ),
    });
  } else if (facts.metres >= 200) {
    notable.push({ emoji: "🗺️", text: `Walked ${distance(facts.metres)}.` });
  }
  const rain = facts.weather.filter((w) => w.falling === "rain").map((w) => w.label);
  const snow = facts.weather.filter((w) => w.falling === "snow").map((w) => w.label);
  if (rain.length > 0) {
    notable.push({
      emoji: "🌧️",
      text: pick(
        [
          `Caught in the rain: ${list(rain.slice(0, 2))}.`,
          `Didn't let the rain stop it: ${list(rain.slice(0, 2))}.`,
        ],
        day,
        6,
      ),
    });
  }
  if (snow.length > 0) {
    notable.push({ emoji: "🌨️", text: `Snowed on: ${list(snow.slice(0, 2))}.` });
  }
  const empty = needPhrases(facts.emptyNeeds);
  if (empty.length > 0) notable.push({ emoji: "😣", text: `Was desperately ${list(empty)}!` });
  const low = needPhrases(facts.lowNeeds);
  if (low.length > 0 && empty.length === 0) {
    notable.push({ emoji: "😕", text: `Got ${list(low)}.` });
  }
  const { feed, pet } = facts.visitors;
  const gifts = [
    feed > 0 ? plural(feed, "snack", "snacks") : "",
    pet > 0 ? plural(pet, "pat", "pats") : "",
  ].filter(Boolean);
  if (gifts.length > 0) notable.push({ emoji: "🎁", text: `Visitors brought ${list(gifts)}.` });
  if (facts.highlights.length > 0) {
    notable.push({
      emoji: "💭",
      text: `Will remember: ${facts.highlights.map(describeMoment).join("; ")}.`,
    });
  }
  if (facts.longing) {
    const where = BIOME_NAMES[facts.longing.biome];
    const { days } = facts.longing;
    notable.push({
      emoji: "🧭",
      text:
        days === null
          ? `Curious about ${where}: it's never been!`
          : pick(
              [
                `Hasn't seen ${where} in ${plural(days, "day", "days")} and is itching to go.`,
                `Misses ${where}: it's been ${plural(days, "day", "days")}.`,
              ],
              day,
              7,
            ),
    });
  }

  const ate = facts.meals > 0 ? `ate ${times(facts.meals)}` : "didn't eat";
  const slept = facts.sleptSeconds > 0 ? `slept ${duration(facts.sleptSeconds)}` : "didn't sleep";
  const basics = `${petName} ${ate} and ${slept}.`;

  const busiest = facts.activities.slice(0, 3).map((a) => `${a.label} (${duration(a.seconds)})`);
  const details = [
    basics,
    ...(busiest.length > 0 ? [`Spent the most time ${list(busiest)}.`] : []),
    ...(facts.metres > 0 ? [`Walked ${distance(facts.metres)}.`] : []),
    ...(low.length > 0 ? [`Got ${list(low)}.`] : []),
    ...(empty.length > 0 ? [`Was desperately ${list(empty)}!`] : []),
    ...(gifts.length > 0 ? [`Visitors brought ${list(gifts)}.`] : []),
    ...(facts.highlights.length > 0
      ? [`Will remember: ${facts.highlights.map(describeMoment).join("; ")}.`]
      : []),
    ...(facts.favourite
      ? [
          facts.newFavourite
            ? `New favourite thing: ${facts.favourite.label}!`
            : `Favourite thing: still ${facts.favourite.label}.`,
        ]
      : []),
  ];

  return {
    headline: headline(facts),
    lines: [...notable.slice(0, MOST_LINES - 1), { emoji: "🍽️", text: basics }],
    details,
  };
}

/** The digest as plain text: the headline, then its lines. */
export function writeDigest(facts: DigestFacts, petName: string): string {
  const story = digestStory(facts, petName);
  return [`${story.headline}.`, ...story.lines.map((line) => line.text)].join(" ");
}
