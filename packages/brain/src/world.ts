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
}

/**
 * A "smart object": it advertises what it can do for the pet. Adding an object to the
 * world gives the pet new options without touching the brain.
 */
export interface WorldObject {
  readonly id: string;
  readonly name: string;
  readonly position: Point;
  readonly actions: readonly ActionDef[];
}

/**
 * An action that doesn't need an object: done on the spot (`here`), at a random spot the pet
 * can walk straight to (`anywhere`), or somewhere in a patch of long grass (`long grass`).
 */
export interface FreeActionDef extends ActionDef {
  readonly where: "here" | "anywhere" | "long grass";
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

export interface World {
  /**
   * Which layout of the world this is. A saved pet whose world is an older version is moved
   * into the current starter world when the server starts.
   */
  readonly version: number;
  /** The planet's radius, metres. Everything lives on its surface. */
  readonly radius: number;
  readonly objects: readonly WorldObject[];
  readonly freeActions: readonly FreeActionDef[];
  /** Everything solid, all over the planet. */
  readonly obstacles: readonly Obstacle[];
  /** Patches of long grass. */
  readonly meadows: readonly Meadow[];
}

/**
 * A name for "this action at this object" that's unique in the world, e.g. `"ball.play"`, or
 * just `"wander"` for a free action. Used to remember what the pet has done and liked.
 */
export function actionKey(objectId: string | null, actionId: string): string {
  return objectId === null ? actionId : `${objectId}.${actionId}`;
}
