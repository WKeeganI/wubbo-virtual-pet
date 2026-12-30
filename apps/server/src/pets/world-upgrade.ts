import {
  actionKey,
  activityOf,
  createStarterWorld,
  HOME,
  isWalkable,
  STARTER_WORLD_VERSION,
  type Activity,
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
    streets: world.streets,
    meadows: world.meadows.length,
    waters: world.waters,
  });
}

/**
 * What a pet can carry on doing in a new world: something done right where it is (camping out,
 * a nap, sitting under its umbrella), if the new world still offers it. Walks and things done
 * at an object were planned for the old layout, so it decides afresh instead.
 */
function carryOn(activity: Activity, world: World): Activity {
  if (activity.kind !== "performing") return { kind: "idle" };
  const { commitment } = activity;
  const stillOffered = world.freeActions.some((action) => action.id === commitment.action.id);
  return commitment.objectId === null && commitment.path.length === 0 && stillOffered
    ? activity
    : { kind: "idle" };
}

/**
 * Moves a pet into the current starter world if its saved world isn't laid out like it: an
 * older version, or the same version saved by code that has since changed (a version bump
 * that was forgotten, or the server restarting halfway through an edit). It stays where it is
 * if it can still stand there (otherwise it goes home), and carries on with anything it was
 * doing on the spot, so an update in the night doesn't wake it (`carryOn`); anything else it
 * stops, to decide afresh. Its needs, memories and clock are untouched; its likes come along
 * by activity (`carryLikesInto`). A pet whose world is already the current one is left alone.
 */
export function moveIntoCurrentWorld(stored: StoredPet): {
  readonly pet: StoredPet;
  readonly moved: boolean;
} {
  const current = layoutSignature(createStarterWorld());
  if (stored.world.version >= STARTER_WORLD_VERSION && layoutSignature(stored.world) === current) {
    return { pet: stored, moved: false };
  }
  const world = createStarterWorld();
  const { position } = stored.state;
  const standing = isWalkable(world, position);
  const activity = standing ? carryOn(stored.state.activity, world) : { kind: "idle" as const };
  return {
    pet: {
      ...stored,
      world,
      state: {
        ...stored.state,
        position: standing ? position : HOME,
        activity,
        lastDecision: activity.kind === "idle" ? null : stored.state.lastDecision,
        memory: carryLikesInto(stored.state.memory, world),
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
