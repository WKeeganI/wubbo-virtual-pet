import { createStarterWorld, STARTER_WORLD_VERSION } from "@wubbo/brain";
import type { StoredPet } from "./pet-store.ts";

/**
 * A pet saved in an older layout of the world moves into the current one: the new starter
 * world, and it stops whatever it was doing (its plans were for the old layout) and decides
 * afresh. Its needs, memories, likes and clock are untouched.
 */
export function moveIntoCurrentWorld(stored: StoredPet): {
  readonly pet: StoredPet;
  readonly moved: boolean;
} {
  if (stored.world.version >= STARTER_WORLD_VERSION) return { pet: stored, moved: false };
  return {
    pet: {
      ...stored,
      world: createStarterWorld(),
      state: { ...stored.state, activity: { kind: "idle" } },
    },
    moved: true,
  };
}
