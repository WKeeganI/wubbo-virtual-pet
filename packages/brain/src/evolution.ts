import type { Today } from "./digest.ts";
import { activityOf } from "./world.ts";

// The keys are saved with the pet. Add new paths here, keeping existing ids stable.
export const FORMS = ["tide", "bloom", "sun", "frost", "cloud", "comet"] as const;
export type Form = (typeof FORMS)[number];
export const FEATURE_LIMIT = 2;
export const GROWTH_NIGHTS = 4;
export const MAX_TRAIT = 10;
export const FIRST_EVOLUTION = 14;
const MIN_WINS = 6;
export const HABIT_WINDOW = 10;
export const COLLISION_WINS = 6;

export interface Looks {
  readonly form: Form | null;
  /** Strongest qualifying habits since the first evolution, oldest first. */
  readonly recentHabits: readonly Form[];
  readonly nights: number;
  /** How often each habit shaped the pet. New paths start at zero even in older saves. */
  readonly growth: Readonly<Partial<Record<Form, number>>>;
  readonly features: readonly { readonly kind: Form; readonly stage: number }[];
  /** Previous features stay earned, so old thresholds can't keep bringing them back. */
  readonly pastFeatures: readonly Form[];
  readonly desertSeconds: number;
}

/** Availability belongs to the update, growth belongs to the pet. */
export function featureStatus(looks: Looks, feature: Form) {
  const part = looks.features.find((f) => f.kind === feature);
  if (!part) return looks.pastFeatures.includes(feature) ? "past" : "unearned";
  return part.stage < GROWTH_NIGHTS ? "growing" : "grown";
}

export const NEWBORN_LOOKS: Looks = {
  form: null,
  recentHabits: [],
  nights: 0,
  growth: {},
  features: [],
  pastFeatures: [],
  desertSeconds: 0,
};

/** Both orders share a silhouette. The first form still sets the base coat. */
// 'satisfies' checks each pair against Form while 'as const' keeps the names as literal types.
export const COLLISIONS = [
  { pair: ["tide", "bloom"], name: "Waterlily", result: "a lily crown and leafy fins" },
  { pair: ["tide", "sun"], name: "Lagoon", result: "coral fins and a golden sun crest" },
  { pair: ["tide", "frost"], name: "Glacier", result: "icy fins and crystal horns" },
  { pair: ["tide", "cloud"], name: "Seafoam", result: "a frothy collar and wave fins" },
  { pair: ["tide", "comet"], name: "Starfish", result: "starry fins and a comet tail" },
  { pair: ["bloom", "sun"], name: "Sunflower", result: "a sunflower mane and green leaves" },
  { pair: ["bloom", "frost"], name: "Snowdrop", result: "a snowy flower and crystal leaves" },
  { pair: ["bloom", "cloud"], name: "Clover", result: "floppy ears and a clover crown" },
  { pair: ["bloom", "comet"], name: "Starbloom", result: "a star flower and leafy wings" },
  { pair: ["sun", "frost"], name: "Solstice", result: "a sunset mane and ice horns" },
  { pair: ["sun", "cloud"], name: "Honey", result: "a fluffy golden mane and soft ears" },
  { pair: ["sun", "comet"], name: "Solar Flare", result: "fiery wings and a star-tipped tail" },
  { pair: ["frost", "cloud"], name: "Flurry", result: "a snowy collar and frosted ears" },
  { pair: ["frost", "comet"], name: "Aurora", result: "crystal wings and a shimmering star tail" },
  { pair: ["cloud", "comet"], name: "Nebula", result: "cloud-puff wings and a star crown" },
] as const satisfies readonly { pair: readonly [Form, Form]; name: string; result: string }[];

export type Collision = (typeof COLLISIONS)[number];

/** A strict majority means only one other habit can qualify, even in a full window. */
export function collisionOf({ form, recentHabits }: Looks): Collision | null {
  if (!form || recentHabits.length < COLLISION_WINS) return null;
  const partner = FORMS.find(
    (kind) => kind !== form && recentHabits.filter((h) => h === kind).length >= COLLISION_WINS,
  );
  if (!partner) return null;
  return (
    COLLISIONS.find(
      ({ pair: [a, b] }) => (a === form && b === partner) || (b === form && a === partner),
    ) ?? null
  );
}

interface Path {
  readonly name: string;
  readonly habit: string;
  readonly change: string;
  readonly feature: string;
  readonly result: string;
  readonly progress: string;
  /** Activity ids and how much one completed action counts towards tonight's choice. */
  readonly activities: Readonly<Record<string, number>>;
}

export const PATHS: Readonly<Record<Form, Path>> = {
  tide: {
    name: "Tide",
    progress: "Those little fin ears from days on the lake grew longer.",
    habit: "swimming and boating",
    change: "A day on the lake gave the coat more shine.",
    feature: "fin ears",
    result: "a sweeping tail and sea-blue fins",
    activities: { swim: 2, row: 0.55, fish: 0.3 },
  },
  bloom: {
    name: "Bloom",
    progress: "The little forest sprout unfurled a bit more.",
    habit: "forest outings",
    change: "Time among the trees brought out a leaf-green tint.",
    feature: "leaf sprout",
    result: "a flower crown and a leafy collar",
    activities: { castle: 0.5, "watch-the-deer": 0.4, "chase-the-rabbits": 0.4 },
  },
  sun: {
    name: "Sun",
    progress: "The freckles from the desert sun grew darker.",
    habit: "desert adventures",
    change: "The desert sun warmed the coat a shade.",
    feature: "sun freckles",
    result: "a golden mane and a flame-shaped tail",
    activities: { "sunbathe-with-the-lizards": 0.6 },
  },
  frost: {
    name: "Frost",
    progress: "The tufts that came in after days in the snow grew thicker.",
    habit: "snowy days",
    change: "Time in the snow made the coat fluffier.",
    feature: "frost tufts",
    result: "crystal horns and a snowy ruff",
    activities: { snow: 1, "look-for-penguins": 0.4, "befriend-a-fox": 0.4 },
  },
  cloud: {
    name: "Cloud",
    progress: "That puff tail from all the lazy days grew fluffier.",
    habit: "good meals and long rests",
    change: "Plenty of food and rest made for a rounder tummy.",
    feature: "puff tail",
    result: "long floppy ears and a cloud-soft coat",
    activities: { nap: 1, sit: 1 / 36 },
  },
  comet: {
    name: "Comet",
    progress: "The star earned on long journeys shone a little brighter.",
    habit: "long journeys",
    change: "A day of travelling brought a little growth spurt.",
    feature: "star marking",
    result: "a star-tipped tail and swept-back wings",
    activities: { "ride-the-train": 0.25, explore: 0.1 },
  },
};

const HOUR = 3600;
const FRECKLES = 10 * HOUR;
const FIN_TRIPS = 12;

/** One point is roughly a day spent on that habit. Ties follow the stable order in FORMS. */
function strongestHabit(today: Today): Form | null {
  const time = today.biomeSeconds;
  const scores: Record<Form, number> = {
    tide: 0,
    bloom: (time.forest ?? 0) / (5 * HOUR),
    sun: (time.desert ?? 0) / (4 * HOUR),
    frost: (time.snow ?? 0) / (4 * HOUR),
    cloud: 0,
    comet: today.metres / 2400,
  };
  let meals = today.visitors.feed;
  for (const activity of today.activities) {
    const id = activityOf(activity.key);
    if (id === "eat") meals += activity.count;
    for (const form of FORMS) {
      scores[form] += (PATHS[form].activities[id] ?? 0) * activity.count;
    }
  }
  if (meals < 3) scores.cloud = 0;
  let best: Form | null = null;
  for (const form of FORMS) {
    if (scores[form] >= 1 && (!best || scores[form] > scores[best])) best = form;
  }
  return best;
}

/** A step each night, then a lasting transformation once a clear habit has emerged. */
export function evolve(before: Looks, today: Today, boatTrips: number) {
  const changes: string[] = [];
  const growth = { ...before.growth };
  const habit = strongestHabit(today);
  if (habit && (growth[habit] ?? 0) < MAX_TRAIT) {
    growth[habit] = (growth[habit] ?? 0) + 1;
    changes.push(PATHS[habit].change);
  }

  const desertSeconds = Math.min(FRECKLES, before.desertSeconds + (today.biomeSeconds.desert ?? 0));
  const features = before.features.map(({ kind, stage }) => {
    if (stage < GROWTH_NIGHTS) changes.push(PATHS[kind].progress);
    return { kind, stage: Math.min(GROWTH_NIGHTS, stage + 1) };
  });
  const pastFeatures = [...before.pastFeatures];
  function earn(kind: Form, reason: string) {
    if (pastFeatures.includes(kind) || features.some((f) => f.kind === kind)) return;
    if (features.length >= FEATURE_LIMIT) {
      // Give each feature time to finish growing. The permanent form is a separate layer.
      const oldest = features[0];
      if (!oldest || featureStatus(before, oldest.kind) !== "grown") return;
      features.shift();
      pastFeatures.push(oldest.kind);
      changes.push(
        `The ${PATHS[oldest.kind].feature} faded to make room for ${PATHS[kind].feature}.`,
      );
    }
    features.push({ kind, stage: 1 });
    changes.push(reason);
  }
  if (boatTrips >= FIN_TRIPS) earn("tide", "A dozen boat trips earned a pair of tiny fin ears.");
  if (desertSeconds >= FRECKLES)
    earn("sun", "Ten hours in the desert brought out the first freckles.");
  if (habit && habit !== "sun" && habit !== "tide" && (growth[habit] ?? 0) >= 3)
    earn(habit, `A new feature from ${PATHS[habit].habit} — ${PATHS[habit].feature}!`);

  const nights = before.nights + 1;
  let form = before.form;
  if (!form && nights >= FIRST_EVOLUTION && habit && (growth[habit] ?? 0) >= MIN_WINS) {
    const lead = Math.max(...Object.values(growth));
    if (growth[habit] === lead) {
      form = habit;
      const path = PATHS[form];
      changes.unshift(
        `Evolved into the ${path.name} form! All that time spent on ${path.habit} led to ${path.result}.`,
      );
    }
  }
  const recentHabits =
    before.form && habit
      ? [...before.recentHabits, habit].slice(-HABIT_WINDOW)
      : before.recentHabits;
  const looks: Looks = {
    form,
    nights,
    growth,
    features,
    pastFeatures,
    desertSeconds,
    recentHabits,
  };
  const previous = collisionOf(before);
  const current = collisionOf(looks);
  if (current !== previous && form && habit) {
    if (current)
      changes.unshift(
        `After ${PATHS[habit].habit}, ${PATHS[form].name} and ${PATHS[habit].name} combined into ${current.name} with ${current.result}!`,
      );
    else if (previous)
      changes.unshift(
        `With a shift towards ${PATHS[habit].habit}, ${previous.name} faded and the ${PATHS[form].name} form returned.`,
      );
  }
  return { looks, changes };
}
