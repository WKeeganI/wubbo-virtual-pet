import type { InteractionKind } from "./interactions.ts";
import type { NeedName } from "./needs.ts";
import type { Decision } from "./scoring.ts";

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
      readonly durationSeconds: number;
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
    };
