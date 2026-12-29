import type { Biome } from "./biomes.ts";
import type { DigestFacts } from "./digest.ts";
import type { Opinion } from "./hear.ts";
import type { InteractionKind } from "./interactions.ts";
import type { NeedName } from "./needs.ts";
import type { Decision } from "./scoring.ts";
import type { ActionTag } from "./world.ts";

/**
 * Things that happened during a tick. The brain only reports them; the caller decides what
 * to do (save them, show them, turn them into log lines and the Daily Digest).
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
      /** Where it spent this activity, excluding overnight sleep and train rides. */
      readonly biome?: Biome;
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
      /** It found itself in a different biome when it came to decide something. */
      readonly type: "arrived";
      readonly atMs: number;
      readonly biome: Biome;
      /** Its first time ever there. */
      readonly first: boolean;
    }
  | {
      /** An update brought something visitors wished for (the server marks it granted). */
      readonly type: "wishGranted";
      readonly atMs: number;
      /** "a castle in the deep forest" */
      readonly about: string;
      /** How many times it was asked for. */
      readonly count: number;
    }
  | {
      /** It found itself in a newer world (an update) and spotted what's new in it. */
      readonly type: "noticed";
      readonly atMs: number;
      /** "the castle" */
      readonly things: readonly string[];
    }
  | {
      /** A visitor said something with the sentence builder (words.ts), and it replied. */
      readonly type: "heard";
      /** A suggestion for something in the world already, so it stays off the wish list. */
      readonly alreadyHere?: boolean;
      readonly atMs: number;
      /** The sentence shape and its words' ids. */
      readonly shape: string;
      readonly words: readonly string[];
      /** As it read, with the pet's name: "Wubbo, you should build a snowman." */
      readonly sentence: string;
      /** What it thought of a wish or a removal (null for kind words and questions). */
      readonly opinion: Opinion | null;
      readonly reply: string;
    }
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
      /** The facts of the day that just ended, for the Daily Digest. */
      readonly digest: DigestFacts;
    };
