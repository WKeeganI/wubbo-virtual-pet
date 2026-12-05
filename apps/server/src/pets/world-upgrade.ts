import {
  actionKey,
  activityOf,
  createStarterWorld,
  HOME,
  STARTER_WORLD_VERSION,
  type Like,
  type Memory,
  type World,
} from "@wubbo/brain";
import type { StoredPet } from "./pet-store.ts";

/**
 * A pet's likes carried into a new world: kept by activity (as likes now are: `"ball.play"`
 * → `"play"`), the strongest kept where two become one, and dropped for activities the world
 * no longer offers (the shed's pottering), so the HUD can't name a favourite that's gone.
 */
export function carryLikesInto(memory: Memory, world: World): Memory {
  const offered = new Set([
    ...world.objects.flatMap((o) => o.actions.map((a) => activityOf(actionKey(o.id, a.id)))),
    ...world.freeActions.map((a) => a.id),
  ]);
  const likes: Like[] = [];
  // Likes are kept most liked first, so the first of two that become one is the stronger.
  for (const like of memory.likes) {
    const key = activityOf(like.key);
    if (offered.has(key) && !likes.some((l) => l.key === key)) likes.push({ ...like, key });
  }
  return { ...memory, likes };
}

/**
 * A pet saved in an older layout of the world moves into the current one: the new starter
 * world, back home in the middle of the garden, and it stops whatever it was doing (its
 * plans were for the old layout) and decides afresh. Its needs, memories and clock are
 * untouched; its likes come along by activity (`carryLikesInto`).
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
      state: {
        ...stored.state,
        position: HOME,
        activity: { kind: "idle" },
        lastDecision: null,
        memory: carryLikesInto(stored.state.memory, createStarterWorld()),
      },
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
