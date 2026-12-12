import { observe } from "./day.ts";
import type { BrainEvent } from "./events.ts";
import { applyNeedChanges, type NeedChanges } from "./needs.ts";
import type { PetState } from "./pet.ts";
import { DEFAULT_TUNING, type Tuning } from "./tuning.ts";
import { isWalkable } from "./paths.ts";
import { travel, type Point } from "./planet.ts";
import type { World } from "./world.ts";

/**
 * Things a visitor can do for the pet. They change its needs straight away but don't
 * interrupt what it's doing: the pet still decides for itself.
 */
// `satisfies` checks the object against a type without widening it, so the keys stay
// known ("feed" | "pet" | "throwBall") and `InteractionKind` below can be derived from them.
export const INTERACTIONS = {
  feed: { label: "was given a snack", effects: { hunger: 20 } },
  pet: { label: "got a pat", effects: { social: 15, fun: 5 } },
  throwBall: { label: "caught its ball", effects: { fun: 5 } },
} as const satisfies Record<string, { label: string; effects: NeedChanges }>;

export type InteractionKind = keyof typeof INTERACTIONS;

/** Whether the pet is asleep: for the night (camping, in a cottage...), or just a nap. */
export function asleep(state: PetState, tuning: Tuning = DEFAULT_TUNING): "night" | "nap" | null {
  const { activity } = state;
  if (activity.kind !== "performing") return null;
  const id = activity.commitment.action.id;
  if (tuning.sleepActionIds.includes(id)) return "night";
  if (tuning.napActionIds.includes(id)) return "nap";
  return null;
}

/**
 * Applies a visitor's interaction to the pet. A pat or a snack wakes it from a nap (it decides
 * afresh); asleep for the night, visitors should leave it be (see `asleep`: the server and the
 * page don't offer it).
 */
export function interact(
  state: PetState,
  kind: InteractionKind,
  nowMs: number,
  tuning: Tuning = DEFAULT_TUNING,
): { readonly state: PetState; readonly event: BrainEvent } {
  const interaction = INTERACTIONS[kind];
  const woken = asleep(state, tuning) === "nap";
  const label = woken ? `${interaction.label} and woke up from its nap` : interaction.label;
  const event: BrainEvent = { type: "interacted", atMs: nowMs, kind, label };
  const fed = {
    ...state,
    needs: applyNeedChanges(state.needs, interaction.effects, 1),
    ...(woken ? { activity: { kind: "idle" as const } } : {}),
  };
  // A visit is memorable. (It can't end the day: only sleep or the next tick can.)
  return { state: observe(fed, [event], nowMs, tuning).state, event };
}

/** A copy of the world with one object moved, e.g. after the ball is thrown. */
export function moveObject(world: World, objectId: string, position: Point): World {
  return {
    ...world,
    objects: world.objects.map((object) =>
      object.id === objectId ? { ...object, position } : object,
    ),
  };
}

/** How far a visitor throws the ball, metres. */
const THROW_NEAR = 4;
const THROW_FAR = 12;

/**
 * Where a ball thrown for the pet lands: somewhere a few metres from `from` (the pet), on
 * open ground. `random` gives numbers in [0, 1); it's passed in, so the same numbers always
 * land the ball in the same place.
 */
export function ballLanding(world: World, from: Point, random: () => number): Point {
  for (let attempt = 0; attempt < 8; attempt++) {
    const spot = travel(
      from,
      random() * Math.PI * 2,
      THROW_NEAR + random() * (THROW_FAR - THROW_NEAR),
    );
    if (isWalkable(world, spot)) return spot;
  }
  return from; // nowhere open nearby: it lands at the pet's feet
}
