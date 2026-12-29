import {
  activityOf,
  addDay,
  checkSaid,
  featureStatus,
  isOpenWish,
  opinionOf,
  wishText,
  type PetState,
  type Said,
  type World,
} from "@wubbo/brain";
import { z } from "zod";
import { sayRequestSchema } from "./api.ts";
import { opinionSchema } from "./brain-schemas.ts";

const wishSchema = z.strictObject({
  about: z.string(),
  emoji: z.string(),
  count: z.int().positive(),
  opinion: opinionSchema,
});
const openSchema = wishSchema.extend({ request: sayRequestSchema });
const activityGrant = wishSchema.extend({
  grantedAt: z.number(),
  /** Totals and tastes belong to an activity, across all the places it can be done. */
  activity: z.string(),
  times: z.int().nonnegative(),
});

const featureGrant = wishSchema.extend({
  grantedAt: z.number(),
  feature: z.enum(["unearned", "growing", "grown", "past"]),
});
const grantedSchema = z.union([activityGrant, featureGrant]);

/** GET /api/v1/wishes. No visitor data, last-request times or unchecked word ids. */
export const wishBoardSchema = z.strictObject({
  open: z.array(openSchema),
  /** Include appearance wishes even when they fall outside the overall top ten. */
  looks: z.array(openSchema),
  granted: z.array(grantedSchema),
});
export type WishBoard = z.infer<typeof wishBoardSchema>;
export type BoardGrant = z.infer<typeof grantedSchema>;

interface RequestCount extends Said {
  readonly count: number;
  readonly lastAskedAt: number;
  readonly grantedAt: number | null;
}

const TOP_WISHES = 10;

/** The server and the throwaway browser pet use the same rules for what goes on the board. */
export function buildWishBoard(
  rows: readonly RequestCount[],
  state: PetState,
  world: World,
): WishBoard {
  const board: WishBoard = { open: [], looks: [], granted: [] };
  const totals = addDay(state.lifetime, state.today).activities;
  const labels = new Map(world.freeActions.map((a) => [a.id, a.label]));
  for (const object of world.objects) {
    for (const action of object.actions) labels.set(action.id, action.label);
  }
  const sorted = [...rows].sort((a, b) => b.count - a.count || b.lastAskedAt - a.lastAskedAt);
  for (const row of sorted) {
    const sentence = checkSaid(row);
    if ("error" in sentence || sentence.shape.purpose !== "wish") continue;
    const [first, place] = sentence.words;
    if (!first) continue;
    if (row.grantedAt === null && board.open.length >= TOP_WISHES && first.kind !== "feature")
      continue;
    // Skip stale rows if the saved grant and the current world disagree.
    const stillOpen = row.grantedAt === null;
    if (isOpenWish(sentence, world) !== stillOpen) continue;
    const wish = {
      about: wishText(sentence),
      emoji: first.emoji ?? "⭐",
      count: row.count,
      opinion: opinionOf(state, first, world, place),
    };
    if (row.grantedAt === null) {
      const entry = {
        ...wish,
        request: { shape: sentence.shape.id, words: sentence.words.map((word) => word.id) },
      };
      if (board.open.length < TOP_WISHES) board.open.push(entry);
      if (first.kind === "feature") board.looks.push(entry);
      continue;
    }
    if (first.feature) {
      board.granted.push({
        ...wish,
        grantedAt: row.grantedAt,
        feature: featureStatus(state.looks, first.feature),
      });
      continue;
    }
    if (!first.activity) continue;
    const id = activityOf(first.activity);
    const activity = labels.get(id);
    if (!activity) continue;
    board.granted.push({
      ...wish,
      grantedAt: row.grantedAt,
      activity,
      times: totals[id]?.count ?? 0,
    });
  }
  board.granted.sort((a, b) => b.grantedAt - a.grantedAt);
  return board;
}

export const WISH_VIEWS = {
  loves: "loves it",
  likes: "likes it",
  meh: "is on the fence",
  notKeen: "isn’t keen",
  curious: "is curious",
};

/** A grant is a change to the world. Trying it is a separate decision by the pet. */
export function grantUpdate(grant: BoardGrant, name: string): string {
  // "in" narrows the union to a feature grant, much like a C# property pattern.
  if ("feature" in grant) {
    switch (grant.feature) {
      case "past":
        return `${name} once had ${grant.about}.`;
      case "unearned":
        return `Added in an update. ${name} hasn’t earned this feature yet.`;
      case "growing":
        return `${name} is growing ${grant.about}!`;
      case "grown":
        return `${name} has ${grant.about} now!`;
    }
  }
  if (grant.times === 0) return `${name} hasn’t tried ${grant.activity} yet.`;
  return `${name} tried ${grant.activity} and ${WISH_VIEWS[grant.opinion]}.`;
}
