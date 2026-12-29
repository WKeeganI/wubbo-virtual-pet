import type { Biome } from "./biomes.ts";
import type { RecentAction } from "./boredom.ts";
import { NEWBORN_DISCOVERIES, type Discoveries } from "./discovery.ts";
import { newDay, type Today } from "./digest.ts";
import { NEWBORN_LOOKS, type Looks } from "./evolution.ts";
import { EMPTY_MEMORY, type Memory } from "./memory.ts";
import { needsFrom, type Needs } from "./needs.ts";
import { createPersonality, type Personality } from "./personality.ts";
import type { Decision } from "./scoring.ts";
import type { Point } from "./planet.ts";
import { HOME } from "./starter-world.ts";
import type { ActionDef } from "./world.ts";

/** An action the pet has committed to, and where it's doing it. */
export interface Commitment {
  /** A copy of the action, so a change to the world can't break an action in progress. */
  readonly action: ActionDef;
  /** The object it's using, or null for a free action. */
  readonly objectId: string | null;
  readonly target: Point;
  /**
   * Where it still has to walk to get there, in order, ending at `target`: a route around
   * obstacles (paths.ts). Empty means walk straight to the target.
   */
  readonly path: readonly Point[];
}

/**
 * What the pet is doing right now: Idle → Moving → Performing → Idle.
 * A "discriminated union": `kind` says which shape it is, and TypeScript narrows the type
 * in `switch (activity.kind)`, like pattern matching on a C# record hierarchy.
 */
export type Activity =
  | { readonly kind: "idle" }
  | { readonly kind: "moving"; readonly commitment: Commitment }
  | {
      readonly kind: "performing";
      readonly commitment: Commitment;
      readonly remainingSeconds: number;
    };

/** Everything about one pet. Plain data, so it can be saved, sent and compared. */
export interface PetState {
  readonly name: string;
  readonly looks: Looks;
  readonly personality: Personality;
  readonly needs: Needs;
  readonly position: Point;
  readonly activity: Activity;
  /** The most recent decision, with its full score breakdown. */
  readonly lastDecision: Decision | null;
  /** What it chose lately, oldest first: the source of boredom. */
  readonly recent: readonly RecentAction[];
  readonly memory: Memory;
  readonly today: Today;
  /** Where it's been on the planet: what exploring steers by. */
  readonly travels: Travels;
  /** Running totals over its whole life, for the Daily Digest's milestones. */
  readonly lifetime: Lifetime;
  /**
   * Visitors' suggestions it liked, for things it can already do ("go swimming"): each a small
   * pull towards that activity until it wears off (see hear.ts and `nudgeFor` in scoring.ts).
   */
  readonly nudges: readonly Nudge[];
  /** The last world it knew, and the new things it's curious about (discovery.ts). */
  readonly discoveries: Discoveries;
}

/** A liked suggestion: a small, short-lived pull towards an activity it can do. */
export interface Nudge {
  /** The activity (`activityOf` an action key): "swim". */
  readonly activity: string;
  /** How much it adds to that activity's score: small, well below a real need. */
  readonly strength: number;
  /** When it wears off, on the pet's clock. */
  readonly untilMs: number;
}

/** Running totals over the pet's life, added to each night when its day ends. */
export interface Lifetime {
  /** How far it has walked, metres. */
  readonly metres: number;
  /** How many times it has done each activity (`activityOf` an action key), and its wording. */
  readonly activities: Readonly<Record<string, { readonly count: number; readonly label: string }>>;
}

export const NO_LIFETIME: Lifetime = { metres: 0, activities: {} };

/**
 * Where the pet has been, biome by biome. Exploring stays a while in a biome it's just reached,
 * then heads for the one it's missed longest, so it gets all round the planet.
 */
export interface Travels {
  /** The biome it was in when it last decided something (null: not yet), and since when. */
  readonly biome: Biome | null;
  readonly arrivedMs: number;
  /** When it was last in each biome, on its clock (missing: never). */
  readonly lastSeen: Readonly<Partial<Record<Biome, number>>>;
}

export const NO_TRAVELS: Travels = { biome: null, arrivedMs: 0, lastSeen: {} };

/** Notes that the pet is in `biome` at `atMs`: a new arrival if it wasn't there last time. */
export function noteBiome(travels: Travels, biome: Biome, atMs: number): Travels {
  return {
    biome,
    arrivedMs: travels.biome === biome ? travels.arrivedMs : atMs,
    lastSeen: { ...travels.lastSeen, [biome]: atMs },
  };
}

export interface CreatePetOptions {
  readonly name: string;
  readonly personality?: Partial<Personality>;
  readonly needs?: Partial<Needs>;
  readonly position?: Point;
}

const STARTING_NEED = 80;

export function createPet(options: CreatePetOptions): PetState {
  return {
    name: options.name,
    looks: NEWBORN_LOOKS,
    personality: createPersonality(options.personality),
    needs: needsFrom((need) => options.needs?.[need] ?? STARTING_NEED),
    // A newborn starts in the clearing at home, in the middle of the garden.
    position: options.position ?? HOME,
    activity: { kind: "idle" },
    lastDecision: null,
    recent: [],
    memory: EMPTY_MEMORY,
    today: newDay(null),
    travels: NO_TRAVELS,
    lifetime: NO_LIFETIME,
    nudges: [],
    discoveries: NEWBORN_DISCOVERIES,
  };
}
