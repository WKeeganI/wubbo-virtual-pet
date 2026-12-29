import { rememberChoice } from "./boredom.ts";
import { decayWhileDoing } from "./clock.ts";
import { observe } from "./day.ts";
import { noticeNew, satisfied } from "./discovery.ts";
import type { BrainEvent } from "./events.ts";
import { feelingAbout } from "./memory.ts";
import { applyNeedChanges, decayNeeds, NEED_NAMES, type Needs } from "./needs.ts";
import { noteBiome, type PetState } from "./pet.ts";
import type { Rng } from "./rng.ts";
import { timedRide } from "./railway.ts";
import { decide } from "./scoring.ts";
import { DEFAULT_TUNING, type Tuning } from "./tuning.ts";
import { distance, moveTowards } from "./planet.ts";
import { biomeOf } from "./weather.ts";
import { actionKey, type World } from "./world.ts";

export interface TickInput {
  readonly world: World;
  /** Seconds since the last tick. Any size works: a big step is split at every state change. */
  readonly dtSeconds: number;
  /** The time at the start of this tick, in milliseconds. Only used to timestamp events. */
  readonly nowMs: number;
  readonly rng: Rng;
  readonly tuning?: Tuning;
}

export interface TickResult {
  readonly state: PetState;
  readonly events: readonly BrainEvent[];
}

/** Rounding slack for floating-point time. */
const EPSILON = 1e-9;

/**
 * Advances a pet by `dtSeconds`: needs decay, it walks, it performs, and when it's idle it
 * decides what to do next. Pure: returns a new state and never changes the one passed in.
 */
export function tick(state: PetState, input: TickInput): TickResult {
  const tuning = input.tuning ?? DEFAULT_TUNING;
  const events: BrainEvent[] = [];
  let pet = state;
  let elapsed = 0;

  for (let step = 0; step < tuning.maxStepsPerTick; step++) {
    const remaining = input.dtSeconds - elapsed;
    if (remaining <= EPSILON) break;
    const atMs = input.nowMs + elapsed * 1000;
    const { activity } = pet;

    switch (activity.kind) {
      case "idle": {
        // A newer world than the last it knew (an update)? It notices what's new first.
        const noticed = noticeNew(pet, input.world, atMs, tuning);
        pet = noticed.state;
        events.push(...noticed.events);
        // Deciding takes no time; the loop carries on with the new activity.
        const { decision, commitment } = decide(pet, input.world, tuning, input.rng, atMs);
        // Somewhere new since it last decided? (Not where it was born: that's just home.)
        const here = input.world.biomes ? biomeOf(input.world, pet.position) : null;
        if (here && pet.travels.biome !== null && pet.travels.biome !== here) {
          events.push({
            type: "arrived",
            atMs,
            biome: here,
            first: pet.travels.lastSeen[here] === undefined,
          });
        }
        events.push({ type: "decided", atMs, decision });
        pet = {
          ...pet,
          lastDecision: decision,
          activity: { kind: "moving", commitment },
          recent: rememberChoice(
            pet.recent,
            {
              key: actionKey(commitment.objectId, commitment.action.id),
              atMs,
              seconds: commitment.action.durationSeconds,
              at: commitment.target,
            },
            tuning,
          ),
          // Noted at each decision: often enough to know where it's been.
          travels: here ? noteBiome(pet.travels, here, atMs) : pet.travels,
        };
        break;
      }

      case "moving": {
        const { commitment } = activity;
        // Walk to the next waypoint on the route (or straight to the target).
        const next = commitment.path[0] ?? commitment.target;
        const secondsToNext = distance(pet.position, next) / tuning.walkSpeed;
        const used = Math.min(remaining, secondsToNext);
        const needs = decayNeeds(pet.needs, tuning.decayPerHour, used);
        elapsed += used;
        events.push(...needEvents(pet.needs, needs, input.nowMs + elapsed * 1000, tuning));
        pet = {
          ...pet,
          needs,
          position: moveTowards(pet.position, next, used * tuning.walkSpeed),
          today: { ...pet.today, metres: pet.today.metres + used * tuning.walkSpeed },
        };
        if (used < secondsToNext - EPSILON) break;
        if (commitment.path.length > 1) {
          // At a waypoint: on to the next one.
          pet = {
            ...pet,
            position: next,
            activity: {
              kind: "moving",
              commitment: { ...commitment, path: commitment.path.slice(1) },
            },
          };
          break;
        }
        // A train ride is timed from now, at the platform: the wait, then the ride.
        const startMs = input.nowMs + elapsed * 1000;
        const action = timedRide(commitment.action, commitment.objectId, input.world, startMs);
        pet = {
          ...pet,
          position: commitment.target,
          activity: {
            kind: "performing",
            commitment: { ...commitment, action, path: [] },
            remainingSeconds: action.durationSeconds,
          },
        };
        events.push({
          type: "started",
          atMs: startMs,
          actionId: action.id,
          label: action.label,
          objectId: commitment.objectId,
        });
        break;
      }

      case "performing": {
        const { commitment } = activity;
        const { action } = commitment;
        const used = Math.min(remaining, activity.remainingSeconds);
        const fraction = action.durationSeconds > 0 ? used / action.durationSeconds : 1;
        const decayed = decayNeeds(pet.needs, decayWhileDoing(action, tuning), used);
        const needs = applyNeedChanges(decayed, action.effects, fraction);
        const remainingSeconds = activity.remainingSeconds - used;
        elapsed += used;
        const endMs = input.nowMs + elapsed * 1000;
        events.push(...needEvents(pet.needs, needs, endMs, tuning));

        if (remainingSeconds <= EPSILON) {
          // Done it: if it was something new it was curious about, it's seen it now.
          pet = satisfied({ ...pet, needs, activity: { kind: "idle" } }, commitment);
          // Off the train at the station it rode to.
          if (action.ride) pet = { ...pet, position: action.ride.at };
          // The last decision is the one that started this action: nothing decides mid-action.
          const decision = pet.lastDecision;
          const sameAction =
            decision?.actionId === action.id && decision.objectId === commitment.objectId;
          events.push({
            type: "finished",
            atMs: endMs,
            actionId: action.id,
            label: action.label,
            objectId: commitment.objectId,
            key: actionKey(commitment.objectId, action.id),
            tags: action.tags,
            durationSeconds: action.durationSeconds,
            ...(input.world.biomes && !action.ride && !tuning.sleepActionIds.includes(action.id)
              ? { biome: biomeOf(input.world, commitment.target) }
              : {}),
            feeling: sameAction ? feelingAbout(decision, tuning) : 0,
          });
        } else {
          pet = { ...pet, needs, activity: { kind: "performing", commitment, remainingSeconds } };
        }
        break;
      }
    }
  }

  return observe(pet, events, input.nowMs + input.dtSeconds * 1000, tuning);
}

/** Events for needs that just crossed the "low" line or hit zero. */
function needEvents(before: Needs, after: Needs, atMs: number, tuning: Tuning): BrainEvent[] {
  const events: BrainEvent[] = [];
  for (const need of NEED_NAMES) {
    if (before[need] >= tuning.lowNeed && after[need] < tuning.lowNeed) {
      events.push({ type: "needLow", atMs, need, value: after[need] });
    }
    if (before[need] > 0 && after[need] <= 0) {
      events.push({ type: "needEmpty", atMs, need });
    }
  }
  return events;
}
