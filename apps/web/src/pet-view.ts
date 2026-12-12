import type { PetState, World } from "@wubbo/brain";
import type { LogLine } from "@wubbo/shared";
import type { Speed } from "./sim/pet-sim.ts";

/**
 * What the scene and HUD read each frame. Two things provide it: the server's live stream
 * (the real pet) and the in-browser simulation (`?local`, for trying things out).
 */
export interface PetView {
  readonly state: PetState;
  readonly world: World;
  /** The pet's clock: milliseconds since day 1, 00:00. */
  readonly nowMs: number;
  /** Newest first. */
  readonly log: readonly LogLine[];
  /** The simulation speed, or null when time isn't ours to change (the server's pet). */
  readonly speed: Speed | null;
}

/** How saying something to the pet went: its reply, or why it couldn't hear it. */
export type SayOutcome = { readonly reply: string } | { readonly error: string };
