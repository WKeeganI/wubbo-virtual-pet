import type { InteractionKind } from "./interactions.ts";
import type { Like, Moment } from "./memory.ts";
import type { NeedName } from "./needs.ts";
import type { Decision } from "./scoring.ts";
import type { ActionTag } from "./world.ts";

/**
 * Things that happened during a tick. The brain only reports them; the caller decides what
 * to do (save them, show them, give them to the AI advisor as context).
 */
export type BrainEvent =
  | { readonly type: "decided"; readonly atMs: number; readonly decision: Decision }
  | {
      readonly type: "started";
      readonly atMs: number;
      readonly actionId: string;
      readonly label: string;
      readonly objectId: string | null;
    }
  | {
      readonly type: "finished";
      readonly atMs: number;
      readonly actionId: string;
      readonly label: string;
      readonly objectId: string | null;
      /** From `actionKey()`, e.g. `"ball.play"`. */
      readonly key: string;
      readonly tags: readonly ActionTag[];
      readonly durationSeconds: number;
      /** How it felt, -1 to 1 (see `feelingAbout`). */
      readonly feeling: number;
    }
  | {
      readonly type: "needLow";
      readonly atMs: number;
      readonly need: NeedName;
      readonly value: number;
    }
  | { readonly type: "needEmpty"; readonly atMs: number; readonly need: NeedName }
  | {
      readonly type: "interacted";
      readonly atMs: number;
      readonly kind: InteractionKind;
      readonly label: string;
    }
  | {
      /** The pet's day is over: it went to sleep (or went too long without). */
      readonly type: "dayEnded";
      readonly atMs: number;
      readonly reason: "sleep" | "longDay";
      /** The moments sleep kept in long-term memory. */
      readonly kept: readonly Moment[];
      readonly favourite: Like | null;
      readonly newFavourite: boolean;
    };
