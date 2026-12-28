import {
  activityOf,
  addDay,
  checkSaid,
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
const grantedSchema = wishSchema.extend({
  grantedAt: z.number(),
  /** Totals and tastes belong to an activity, across all the places it can be done. */
  activity: z.string(),
  times: z.int().nonnegative(),
});

/** GET /api/v1/wishes. No visitor data, last-request times or unchecked word ids. */
export const wishBoardSchema = z.strictObject({
  open: z.array(wishSchema.extend({ request: sayRequestSchema })),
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
  const board: WishBoard = { open: [], granted: [] };
  const totals = addDay(state.lifetime, state.today).activities;
  const labels = new Map(world.freeActions.map((a) => [a.id, a.label]));
  for (const object of world.objects) {
    for (const action of object.actions) labels.set(action.id, action.label);
  }
  const sorted = [...rows].sort((a, b) => b.count - a.count || b.lastAskedAt - a.lastAskedAt);
  for (const row of sorted) {
    if (row.grantedAt === null && board.open.length >= TOP_WISHES) continue;
    const sentence = checkSaid(row);
    if ("error" in sentence || sentence.shape.purpose !== "wish") continue;
    const [first, place] = sentence.words;
    if (!first?.activity) continue;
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
      board.open.push({
        ...wish,
        request: { shape: sentence.shape.id, words: sentence.words.map((word) => word.id) },
      });
      continue;
    }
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
  if (grant.times === 0) return `${name} hasn’t tried ${grant.activity} yet.`;
  return `${name} tried ${grant.activity} and ${WISH_VIEWS[grant.opinion]}.`;
}
