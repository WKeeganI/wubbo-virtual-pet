import type { BiomeSpec } from "./biomes.ts";
import type { NeedChanges } from "./needs.ts";
import type { Point } from "./planet.ts";

/** What kind of thing an action is. Personality traits push whole kinds up or down. */
export const ACTION_TAGS = ["food", "rest", "play", "explore", "social", "clean"] as const;
export type ActionTag = (typeof ACTION_TAGS)[number];

/** Something the pet can do. */
export interface ActionDef {
  /** Unique within its object (or among free actions), e.g. `"eat"`. */
  readonly id: string;
  /** What the pet is doing, phrased to follow "is": `"eating from the bowl"`. */
  readonly label: string;
  readonly durationSeconds: number;
  /**
   * The total change to each need over the whole action, on top of normal decay.
   * Positive values are what the action is for; negative ones are its side effects.
   */
  readonly effects: NeedChanges;
  readonly tags: readonly ActionTag[];
  /**
   * Whether getting started takes effort, as going to an object always does: settling down
   * for a nap, a trip to the lake. Leave it out for pastimes that are their own reward.
   */
  readonly costsEffort?: boolean | undefined;
  /**
   * Only offered while this is falling where the pet is (splashing in puddles, playing in
   * the snow, a bed indoors on a wet night), and the weather never puts it off.
   */
  readonly weather?: "rain" | "snow" | undefined;
  /**
   * For a train ride: the station it gets off at (its object's id) and where it'll be then,
   * on that station's platform. It waits for the train, rides, and is there when it's done.
   */
  readonly ride?: { readonly to: string; readonly at: Point } | undefined;
}

/**
 * The railway: one train going round and round a loop of track, stopping at each station a
 * while (`train`, a `Roaming`, so where it is comes from the clock alone, as an animal's
 * does), and the stations in the order it calls at them (their objects' ids).
 */
export interface Railway {
  readonly train: Roaming;
  readonly stations: readonly string[];
}

/**
 * How an animal (or a little group of them) roams its biome: round and round a loop of
 * stops, walking each leg (around trees and rocks) and stopping a while at each to graze or
 * sunbathe. Where it is at any moment is worked out from the clock alone (`whereAt` in
 * roaming.ts), the same in the brain and the 3D scene, so nothing about it is saved or ticked.
 */
export interface Roaming {
  /**
   * The legs of the loop, in order: each from one stop to the next, the stop first. The last
   * leads back to the first stop.
   */
  readonly legs: readonly (readonly Point[])[];
  /** Walking pace, metres a second. */
  readonly speed: number;
  /** How long it stops at each stop, seconds. */
  readonly pauseSeconds: number;
}

/**
 * A "smart object": it advertises what it can do for the pet. Adding an object to the
 * world gives the pet new options without touching the brain.
 */
export interface WorldObject {
  readonly id: string;
  readonly name: string;
  /** Where it is; for something that roams, where its loop starts. */
  readonly position: Point;
  /** For animals: how they roam their biome. The pet meets them at a stop (`meetingPoint`). */
  readonly roams?: Roaming | undefined;
  readonly actions: readonly ActionDef[];
  /** Out of the rain or snow: a building's door, or a big tree to shelter under. */
  readonly sheltered?: boolean | undefined;
  /**
   * The world version that added it, if it came after the first: the pet notices what's new
   * when it finds itself in a newer world (see `noticeNew`).
   */
  readonly addedIn?: number | undefined;
}

/**
 * An action that doesn't need an object: done on the spot (`here`, like camping for the night),
 * at a random spot the pet can walk straight to (`anywhere`), somewhere in a patch of long
 * grass (`long grass`), at the edge of open water (`lakeside`, for fishing), or a good way
 * off, away from where it's been lately (`afar`, for exploring).
 */
export interface FreeActionDef extends ActionDef {
  readonly where: "here" | "anywhere" | "long grass" | "lakeside" | "afar";
  /**
   * Not offered when the pet is right by shelter (a big tree, a door): it's under cover there
   * already, so it doesn't need its umbrella (which would poke into the tree).
   */
  readonly openSkyOnly?: boolean | undefined;
  /** The world version that added it, if it came after the first (see `noticeNew`). */
  readonly addedIn?: number | undefined;
  /**
   * What the pet calls it when it spots it's new: "sand just right for sandcastles". Without
   * one it says the label ("building a sandcastle"), which reads oddly as a thing spotted.
   */
  readonly name?: string | undefined;
}

/**
 * Open water, roughly round, like a lake. The pet can't walk into it (it's an obstacle too),
 * but it can stand at its edge.
 */
export interface Water {
  readonly at: Point;
  /** Metres, along the ground. */
  readonly radius: number;
}

/**
 * A patch of long grass, roughly round. It isn't solid: the pet and visitors walk through it,
 * and the pet can hide in it.
 */
export interface Meadow {
  readonly at: Point;
  /** Metres, along the ground. */
  readonly radius: number;
}

/**
 * Something solid: a tree trunk, a bush, a rock or a building. The pet finds its way around
 * them (paths.ts), and visitors walking in first person bump into them. `kind` says what it
 * is, so the 3D scene knows what to draw; the brain only cares about the shape.
 */
export type Obstacle =
  | {
      readonly shape: "circle";
      readonly kind: string;
      readonly at: Point;
      /** Metres, along the ground. */
      readonly radius: number;
      /** How tall it is (metres): a visitor can jump over something lower than a jump. */
      readonly height: number;
    }
  | {
      readonly shape: "box";
      readonly kind: string;
      /** The middle of the box on the ground. */
      readonly at: Point;
      /** Which way its front faces: a compass bearing (radians clockwise from north). */
      readonly facing: number;
      /** Half its size across the front, metres. */
      readonly halfWidth: number;
      /** Half its size from front to back, metres. */
      readonly halfDepth: number;
      readonly height: number;
    };

/** One straight stretch of cobbles on the planet. Branches meet along these stretches. */
export interface Street {
  readonly from: Point;
  readonly to: Point;
}

export interface World {
  /** The centre lines of the village lanes, absent in older worlds. */
  readonly streets?: readonly Street[] | undefined;
  /**
   * Which layout of the world this is. A saved pet whose world is an older version is moved
   * into the current starter world when the server starts.
   */
  readonly version: number;
  /** The planet's radius, metres. Everything lives on its surface. */
  readonly radius: number;
  readonly objects: readonly WorldObject[];
  readonly freeActions: readonly FreeActionDef[];
  /** The railway round the planet, if it has one (world 20). */
  readonly railway?: Railway | undefined;
  /** Everything solid, all over the planet. */
  readonly obstacles: readonly Obstacle[];
  /** Patches of long grass. */
  readonly meadows: readonly Meadow[];
  /** Lakes and the like. */
  readonly waters: readonly Water[];
  /**
   * How the planet's biomes are laid out (biomes.ts), so the brain knows the weather anywhere
   * (weather.ts). Worlds without it are mild everywhere, like a forest.
   */
  readonly biomes?: BiomeSpec | undefined;
}

/**
 * A name for "this action at this object" that's unique in the world, e.g. `"ball.play"`, or
 * just `"wander"` for a free action. Used to remember what the pet has done and liked.
 */
export function actionKey(objectId: string | null, actionId: string): string {
  return objectId === null ? actionId : `${objectId}.${actionId}`;
}

/**
 * The activity part of an action key, the same wherever it's done: `"cottage-3.explore"` →
 * `"explore"`, `"sit"` → `"sit"`. What the pet gets bored of (boredom.ts) and comes to like
 * (memory.ts) is the activity: looking round one cottage is much like looking round the next.
 */
export function activityOf(key: string): string {
  return key.slice(key.indexOf(".") + 1);
}
