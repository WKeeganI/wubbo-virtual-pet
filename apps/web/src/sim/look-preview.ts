import {
  createPet,
  createStarterWorld,
  COLLISION_WINS,
  evolve,
  FIRST_EVOLUTION,
  NEWBORN_LOOKS,
  newDay,
  type Form,
  type Looks,
  type PetState,
  type Today,
} from "@wubbo/brain";
import type { Reaction } from "../scene/reactions.ts";

/** Sample routines for the local viewer. Reuse the real growth rules without running a month of pathfinding. */
function routine(path: Form): Today {
  const day = newDay(0);
  const activity = (key: string, count: number) => ({
    key,
    count,
    label: key,
    seconds: count * 600,
    tags: [],
  });
  switch (path) {
    case "tide":
      return { ...day, activities: [activity("row", 4), activity("swim", 1)] };
    case "bloom":
      return { ...day, biomeSeconds: { forest: 6 * 3600 } };
    case "sun":
      return { ...day, biomeSeconds: { desert: 4 * 3600 } };
    case "frost":
      return { ...day, biomeSeconds: { snow: 5 * 3600 } };
    case "cloud":
      return { ...day, activities: [activity("eat", 4), activity("nap", 2)] };
    case "comet":
      return { ...day, metres: 3000 };
  }
}

export function previewNights(path: Form, partner?: Form): Looks[] {
  const days = [NEWBORN_LOOKS];
  let looks = NEWBORN_LOOKS;
  let trips = 0;
  function spendNights(kind: Form, count: number) {
    const today = routine(kind);
    for (let i = 0; i < count; i++) {
      if (kind === "tide") trips += 4;
      looks = evolve(looks, today, trips).looks;
      days.push(looks);
    }
  }
  spendNights(path, FIRST_EVOLUTION);
  if (partner && partner !== path) spendNights(partner, COLLISION_WINS);
  return days;
}

/** Use real activities and needs so the preview exercises the same choices as the planet. */
export function previewPoses(name: string) {
  const pet = createPet({ name, needs: { fun: 50 } });
  const world = createStarterWorld();
  function doing(id: string, moving = false): PetState {
    const action = world.freeActions.find((a) => a.id === id);
    if (!action) throw new Error("Missing preview activity " + id);
    const commitment = { action, target: pet.position, path: [], objectId: null };
    return {
      ...pet,
      activity: moving
        ? { kind: "moving", commitment }
        : {
            kind: "performing",
            remainingSeconds: action.durationSeconds,
            commitment,
          },
    };
  }
  function example(label: string, state = pet, reaction: Reaction | null = null) {
    return { label, state, reaction };
  }
  return [
    example("Walk", doing("wander", true)),
    example("Row", doing("row")),
    example("Happy", createPet({ name })),
    example("Curious", doing("wander")),
    example("Hungry", createPet({ name, needs: { hunger: 10 } })),
    example("Tired", createPet({ name, needs: { energy: 10 } })),
    example("Sleeping", doing("sleep")),
    example("Patted", pet, "pat"),
    example("Fed", pet, "feed"),
    example("Surprised", pet, "discover"),
  ];
}
