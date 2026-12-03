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

/** An action that doesn't need an object: done on the spot, or at a random spot. */
export interface FreeActionDef extends ActionDef {
  readonly where: "here" | "anywhere";
}

export interface World {
  /** The ground is a square from -halfSize to +halfSize metres on both x and z. */
  readonly halfSize: number;
  readonly objects: readonly WorldObject[];
  readonly freeActions: readonly FreeActionDef[];
}

/**
 * A name for "this action at this object" that's unique in the world, e.g. `"ball.play"`, or
 * just `"wander"` for a free action. Used to remember what the pet has done and liked.
 */
export function actionKey(objectId: string | null, actionId: string): string {
  return objectId === null ? actionId : `${objectId}.${actionId}`;
}
