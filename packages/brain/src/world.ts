import type { NeedChanges } from "./needs.ts";
import type { Vec2 } from "./vec.ts";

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
  readonly position: Vec2;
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
  readonly x: number;
  readonly z: number;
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
      readonly x: number;
      readonly z: number;
      readonly radius: number;
      /** How tall it is (metres): a visitor can jump over something lower than a jump. */
      readonly height: number;
    }
  | {
      readonly shape: "box";
      readonly kind: string;
      /** The centre of the box. */
      readonly x: number;
      readonly z: number;
      readonly halfWidth: number; // along x
      readonly halfDepth: number; // along z
      readonly height: number;
    };

export interface World {
  /**
   * Which layout of the world this is. A saved pet whose world is an older version is moved
   * into the current starter world when the server starts.
   */
  readonly version: number;
  /** The pet lives in the square from -halfSize to +halfSize metres on both x and z. */
  readonly halfSize: number;
  readonly objects: readonly WorldObject[];
  readonly freeActions: readonly FreeActionDef[];
  /** Everything solid, inside the pet's square and out (the forest beyond its edge). */
  readonly obstacles: readonly Obstacle[];
  /** Patches of long grass inside the pet's square. */
  readonly meadows: readonly Meadow[];
}

/**
 * How far the island reaches from the centre: far enough that the corners of the pet's
 * square stay on the grass, with room around them.
 */
export function islandRadius(world: Pick<World, "halfSize">): number {
  return world.halfSize * Math.SQRT2 + 1.5;
}

/**
 * A name for "this action at this object" that's unique in the world, e.g. `"ball.play"`, or
 * just `"wander"` for a free action. Used to remember what the pet has done and liked.
 */
export function actionKey(objectId: string | null, actionId: string): string {
  return objectId === null ? actionId : `${objectId}.${actionId}`;
}
