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
 * JSON with every object's keys in alphabetical order, so the same data always gives the
 * same text. (Plain `JSON.stringify` keeps the order keys were added in, and a world loaded
 * from the database has its keys in the schema's order, not the order it was made in.)
 */
function sortedJson(value: unknown): string {
  // A replacer runs on every value on the way down: rebuild each plain object sorted.
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === "object" && inner !== null && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );
}

/**
 * What a world's laid out from, without what changes as the pet lives in it (where the ball
 * was thrown): its version, size, what's in it and what can be done there. Two worlds with the
 * same layout have the same signature.
 */
export function layoutSignature(world: World): string {
  const kinds: Record<string, number> = {};
  for (const o of world.obstacles) kinds[o.kind] = (kinds[o.kind] ?? 0) + 1;
  return sortedJson({
    version: world.version,
    radius: world.radius,
    objects: world.objects.map((o) => [o.id, o.name, o.actions]),
    freeActions: world.freeActions,
    kinds,
    meadows: world.meadows.length,
    waters: world.waters,
  });
}

/**
 * Moves a pet into the current starter world if its saved world isn't laid out like it: an
 * older version, or the same version saved by code that has since changed (a version bump
 * that was forgotten, or the server restarting halfway through an edit). The pet goes back
 * home and stops whatever it was doing (its plans were for the old layout) to decide afresh.
 * Its needs, memories and clock are untouched; its likes come along by activity
 * (`carryLikesInto`). A pet whose world is already the current one is left alone.
 */
export function moveIntoCurrentWorld(stored: StoredPet): {
  readonly pet: StoredPet;
  readonly moved: boolean;
} {
  const current = layoutSignature(createStarterWorld());
  if (stored.world.version >= STARTER_WORLD_VERSION && layoutSignature(stored.world) === current) {
    return { pet: stored, moved: false };
  }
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
