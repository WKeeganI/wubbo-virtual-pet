import type { BrainEvent } from "./events.ts";
import { distance } from "./planet.ts";
import { meetingPoint } from "./roaming.ts";
import type { Commitment, PetState } from "./pet.ts";
import type { Tuning } from "./tuning.ts";
import type { World } from "./world.ts";

/*
 * Noticing what's new. When an update brings a newer world, the pet notices the things in it
 * that weren't in the last world it knew (`addedIn`), says so, and is curious about each for a
 * few days: a pull to go and see it, however far, until it has tried it. Like wanderlust, it
 * never outweighs a real need.
 */

/**
 * The most new things it's curious about at once: room for everything a pet that's missed a
 * few updates finds (the seven kinds of animal, the railway, sandcastles...).
 */
const MOST_CURIOUS = 12;

/** What it knows of its world, and the new things it wants to see. */
export interface Discoveries {
  /** The world version it last knew (-1: newborn, it hasn't looked yet). */
  readonly seenWorld: number;
  readonly curious: readonly Curiosity[];
}

/** Something new it wants to see: an object, or a thing to do anywhere. */
export interface Curiosity {
  /** The object's id, or the action's id for something done anywhere. */
  readonly id: string;
  /** "the castle". */
  readonly label: string;
  /** When it stops being curious, on its clock, if it hasn't been to see it by then. */
  readonly untilMs: number;
}

export const NEWBORN_DISCOVERIES: Discoveries = { seenWorld: -1, curious: [] };

/**
 * If the world is newer than the last one the pet knew, it notices what's new: a `noticed`
 * event and curiosity about each thing (`tuning.curiosity.hours`). A newborn just takes its
 * world as it finds it.
 */
export function noticeNew(
  state: PetState,
  world: World,
  atMs: number,
  tuning: Tuning,
): { readonly state: PetState; readonly events: readonly BrainEvent[] } {
  const { seenWorld, curious } = state.discoveries;
  if (seenWorld === world.version) return { state, events: [] };
  if (seenWorld < 0 || world.version < seenWorld) {
    return {
      state: { ...state, discoveries: { seenWorld: world.version, curious: [] } },
      events: [],
    };
  }
  const untilMs = atMs + tuning.curiosity.hours * 3_600_000;
  const isNew = (addedIn: number | undefined) => (addedIn ?? 0) > seenWorld;
  // Ten new cottages are one new thing to see: one of each name, the nearest (five groups of
  // rabbits roam the forest: it goes to see the ones nearest).
  const nearest = new Map<string, { id: string; metres: number }>();
  for (const object of world.objects) {
    if (!isNew(object.addedIn)) continue;
    const metres = distance(state.position, meetingPoint(object, atMs));
    const known = nearest.get(object.name);
    if (!known || metres < known.metres) nearest.set(object.name, { id: object.id, metres });
  }
  const fresh: Curiosity[] = [...nearest].map(([name, { id }]) => ({
    id,
    label: `the ${name}`,
    untilMs,
  }));
  for (const action of world.freeActions) {
    if (isNew(action.addedIn)) {
      fresh.push({ id: action.id, label: action.name ?? action.label, untilMs });
    }
  }
  const still = curious.filter((c) => c.untilMs > atMs && !fresh.some((f) => f.id === c.id));
  return {
    state: {
      ...state,
      discoveries: {
        seenWorld: world.version,
        curious: [...fresh, ...still].slice(0, MOST_CURIOUS),
      },
    },
    events: fresh.length > 0 ? [{ type: "noticed", atMs, things: fresh.map((f) => f.label) }] : [],
  };
}

/** The thing a commitment is to: its object's id, or the action's for one done anywhere. */
function thingOf(commitment: Commitment): string {
  return commitment.objectId ?? commitment.action.id;
}

/** How much curiosity pulls it towards doing `commitment` now: its new things only. */
export function curiosityFor(
  state: PetState,
  commitment: Commitment,
  nowMs: number,
  tuning: Tuning,
): number {
  const id = thingOf(commitment);
  return state.discoveries.curious.some((c) => c.id === id && c.untilMs > nowMs)
    ? tuning.curiosity.pull
    : 0;
}

/** The ids of the new things it's still curious about. */
export function curiousIds(state: PetState, nowMs: number): Set<string> {
  return new Set(state.discoveries.curious.filter((c) => c.untilMs > nowMs).map((c) => c.id));
}

/** Once it has tried a new thing, it's seen it: no longer curious. */
export function satisfied(state: PetState, commitment: Commitment): PetState {
  const id = thingOf(commitment);
  if (!state.discoveries.curious.some((c) => c.id === id)) return state;
  return {
    ...state,
    discoveries: {
      ...state.discoveries,
      curious: state.discoveries.curious.filter((c) => c.id !== id),
    },
  };
}
