import type { ActionTag } from "./world.ts";

export const TRAIT_NAMES = ["lazy", "playful", "foodie", "sociable", "curious", "tidy"] as const;
export type TraitName = (typeof TRAIT_NAMES)[number];

/** Each trait runs from -1 (not at all) through 0 (average) to +1 (very). */
export type Personality = Readonly<Record<TraitName, number>>;

export const AVERAGE_PERSONALITY: Personality = {
  lazy: 0,
  playful: 0,
  foodie: 0,
  sociable: 0,
  curious: 0,
  tidy: 0,
};

/** A personality from just the traits you care about; the rest are average. */
export function createPersonality(traits: Partial<Personality> = {}): Personality {
  // `...` spreads one object's properties into another, like a shallow copy with overrides.
  return { ...AVERAGE_PERSONALITY, ...traits };
}

/** Which kinds of action each trait pushes up (positive) or down (negative). */
const TRAIT_EFFECTS: Readonly<Record<TraitName, Partial<Record<ActionTag, number>>>> = {
  lazy: { rest: 1, play: -0.5, explore: -0.5 },
  playful: { play: 1 },
  foodie: { food: 1 },
  sociable: { social: 1 },
  curious: { explore: 1 },
  tidy: { clean: 1 },
};

/** A trait at +1 makes its favourite kind of action 40% more appealing. */
const TRAIT_STRENGTH = 0.4;
const MIN_MULTIPLIER = 0.2;

/** How strongly the personality pushes one kind of action: -1 to 1 for single traits at ±1. */
function traitPush(personality: Personality, tag: ActionTag): number {
  let push = 0;
  for (const trait of TRAIT_NAMES) {
    push += personality[trait] * (TRAIT_EFFECTS[trait][tag] ?? 0);
  }
  return push;
}

/** How much this personality likes an action with these tags. 1 means no effect. */
export function personalityMultiplier(
  personality: Personality,
  tags: readonly ActionTag[],
): number {
  let multiplier = 1;
  for (const tag of tags) {
    multiplier *= Math.max(MIN_MULTIPLIER, 1 + TRAIT_STRENGTH * traitPush(personality, tag));
  }
  return multiplier;
}

/**
 * How much the pet enjoys this kind of action for its own sake, from -1 to 1: a playful pet
 * likes playing even when it isn't bored. Separate from the multiplier above, which only
 * scales how much it wants to fix a need.
 */
export function traitAffinity(personality: Personality, tags: readonly ActionTag[]): number {
  if (tags.length === 0) return 0;
  const total = tags.reduce((sum, tag) => sum + traitPush(personality, tag), 0);
  return Math.min(1, Math.max(-1, total / tags.length));
}
