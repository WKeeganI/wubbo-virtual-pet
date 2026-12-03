import type { BrainEvent } from "./events.ts";
import { consolidate, momentFor, remember } from "./memory.ts";
import type { PetState } from "./pet.ts";
import type { Tuning } from "./tuning.ts";

export interface ObserveResult {
  readonly state: PetState;
  /** The events passed in, plus a `dayEnded` wherever the day ended. */
  readonly events: readonly BrainEvent[];
}

/**
 * What the pet makes of what just happened: memorable events go into short-term memory,
 * and going to sleep ends its day (memories sorted, likes updated). A pet that goes too long
 * without sleep gets its day ended anyway, at `endMs`.
 */
export function observe(
  state: PetState,
  events: readonly BrainEvent[],
  endMs: number,
  tuning: Tuning,
): ObserveResult {
  let pet = state;
  const out: BrainEvent[] = [];
  if (pet.today.startedMs === null)
    pet = { ...pet, today: { startedMs: events[0]?.atMs ?? endMs } };

  for (const event of events) {
    out.push(event);
    const moment = momentFor(event, tuning);
    if (moment) pet = { ...pet, memory: remember(pet.memory, moment, tuning) };
    if (event.type === "started" && tuning.sleepActionIds.includes(event.actionId)) {
      const ended = endDay(pet, event.atMs, "sleep", tuning);
      pet = ended.state;
      out.push(ended.event);
    }
  }

  const startedMs = pet.today.startedMs ?? endMs;
  if (endMs - startedMs >= tuning.longestDaySeconds * 1000) {
    const ended = endDay(pet, endMs, "longDay", tuning);
    pet = ended.state;
    out.push(ended.event);
  }
  return { state: pet, events: out };
}

function endDay(
  state: PetState,
  atMs: number,
  reason: "sleep" | "longDay",
  tuning: Tuning,
): { readonly state: PetState; readonly event: BrainEvent } {
  const night = consolidate(state.memory, tuning);
  return {
    state: { ...state, memory: night.memory, today: { startedMs: atMs } },
    event: {
      type: "dayEnded",
      atMs,
      reason,
      kept: night.kept,
      favourite: night.favourite,
      newFavourite: night.newFavourite,
    },
  };
}
