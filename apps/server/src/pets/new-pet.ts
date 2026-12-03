import { createPet, createStarterWorld, type Personality } from "@wubbo/brain";
import type { NewPet } from "./pet-store.ts";

export interface NewPetOptions {
  readonly name: string;
  readonly personality: Partial<Personality>;
  readonly seed: number;
  /** Real time now, in Unix milliseconds. */
  readonly nowMs: number;
}

/** Midnight (server's local time) at the start of the day containing `ms`. */
export function startOfLocalDay(ms: number): number {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/**
 * A newborn pet in the starter garden. Its clock starts at today's real time of day, so a
 * pet born at 14:05 reads "day 1 14:05". (Time zone: the server's, set with `TZ`.)
 */
export function createNewPet(options: NewPetOptions): NewPet {
  const clockOriginMs = startOfLocalDay(options.nowMs);
  return {
    seed: options.seed,
    rngState: options.seed,
    clockOriginMs,
    simNowMs: options.nowMs - clockOriginMs,
    state: createPet({ name: options.name, personality: options.personality }),
    world: createStarterWorld(),
  };
}
