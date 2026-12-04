import { createStarterWorld, HOME, STARTER_WORLD_VERSION } from "@wubbo/brain";
import type { StoredPet } from "./pet-store.ts";

/**
 * A pet saved in an older layout of the world moves into the current one: the new starter
 * world, back home in the middle of the garden, and it stops whatever it was doing (its
 * plans were for the old layout) and decides afresh. Its needs, memories, likes and clock
 * are untouched.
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
      state: { ...stored.state, position: HOME, activity: { kind: "idle" } },
    },
    moved: true,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Saves from before the world was round hold flat positions ({x, z}) and a flat world, which
 * the current schemas rightly reject. This turns one into the round shape before it's
 * checked: the round starter world (keeping the old version number, so the usual move above
 * still happens and is logged), the pet at home, and idle (its plans were for flat ground).
 * Anything else is passed through untouched.
 */
export function fromFlatSave(
  state: unknown,
  world: unknown,
): { readonly state: unknown; readonly world: unknown } {
  if (!isRecord(world) || "radius" in world) return { state, world };
  const version = typeof world.version === "number" ? world.version : 1;
  return {
    state: isRecord(state) ? { ...state, position: HOME, activity: { kind: "idle" } } : state,
    world: { ...createStarterWorld(), version },
  };
}
