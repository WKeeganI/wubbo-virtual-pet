import { addDay, buildDigest, dayNumber, newDay, tally } from "./digest.ts";
import { evolve } from "./evolution.ts";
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
 * What the pet makes of what just happened: memorable events go into short-term memory and
 * everything is tallied for today's digest. Going to sleep ends its day: memories are sorted,
 * likes updated, and the day's facts come out in a `dayEnded` event. A pet that goes too long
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
  if (pet.today.startedMs === null) {
    pet = { ...pet, today: { ...pet.today, startedMs: events[0]?.atMs ?? endMs } };
  }

  for (const event of events) {
    out.push(event);
    const moment = momentFor(event, tuning);
    pet = {
      ...pet,
      memory: moment ? remember(pet.memory, moment, tuning) : pet.memory,
      today: tally(pet.today, event),
    };
    // Only a sleep on a new day ends it: dozing off again before dawn is the same night. And
    // not a day in which nothing has happened yet (a pet born late at night that goes straight
    // to bed): its first digest waits for a day worth telling.
    if (
      event.type === "started" &&
      tuning.sleepActionIds.includes(event.actionId) &&
      dayNumber(event.atMs, tuning) > pet.today.previousDay &&
      somethingHappened(pet.today)
    ) {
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

/** Whether anything worth a digest happened today: something done, or a visitor. */
function somethingHappened(today: PetState["today"]): boolean {
  return today.activities.length > 0 || Object.values(today.visitors).some((n) => n > 0);
}

function endDay(
  state: PetState,
  atMs: number,
  reason: "sleep" | "longDay",
  tuning: Tuning,
): { readonly state: PetState; readonly event: BrainEvent } {
  const night = consolidate(state.memory, tuning);
  const lifetime = addDay(state.lifetime, state.today);
  const { looks, changes } = evolve(state.looks, state.today, lifetime.activities.row?.count ?? 0);
  const digest = buildDigest(state.today, atMs, night, tuning, {
    changes,
    lifetime: state.lifetime,
    likesBefore: state.memory.likes,
    likesAfter: night.memory.likes,
    travels: state.travels,
  });
  return {
    state: {
      ...state,
      memory: night.memory,
      today: newDay(atMs, digest.day),
      lifetime,
      looks,
    },
    event: { type: "dayEnded", atMs, reason, digest },
  };
}
