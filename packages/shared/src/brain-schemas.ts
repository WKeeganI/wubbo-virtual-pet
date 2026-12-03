import {
  ACTION_TAGS,
  NEED_NAMES,
  TRAIT_NAMES,
  type Activity,
  type ActionDef,
  type Commitment,
  type Decision,
  type FreeActionDef,
  type Needs,
  type PetState,
  type Personality,
  type Vec2,
  type World,
  type WorldObject,
} from "@wubbo/brain";
import { z } from "zod";

/*
 * Zod schemas that mirror the brain's types, so data crossing the wire (or coming back out
 * of the database) is checked before anything trusts it.
 *
 * Two safety nets keep them in step with the brain:
 * - Each schema is annotated `z.ZodType<BrainType>`, so the compiler rejects a schema whose
 *   parsed output couldn't be used as the brain's type (a missing or mistyped field).
 * - They're strict objects, which reject unknown keys, so a field added to the brain but
 *   not here fails the tests that parse real brain state.
 *
 * A Zod schema is roughly a C# DTO and its validator in one: `schema.parse(json)` returns a
 * typed value or throws.
 *
 * Saved pets outlive brain changes. A field added to the brain gets a `.default(...)` here,
 * so a pet saved before it existed still loads, with the field filled in. (Defaults only
 * apply to missing keys; unknown keys are still rejected.)
 */

const needNameSchema = z.enum(NEED_NAMES);

export const needsSchema: z.ZodType<Needs> = z.strictObject({
  hunger: z.number(),
  energy: z.number(),
  fun: z.number(),
  social: z.number(),
  hygiene: z.number(),
});

/** A partial record: only the needs an action changes, e.g. `{ hunger: 45 }`. */
const needChangesSchema = z.partialRecord(needNameSchema, z.number());

export const personalitySchema: z.ZodType<Personality> = z.strictObject({
  lazy: z.number(),
  playful: z.number(),
  foodie: z.number(),
  sociable: z.number(),
  curious: z.number(),
  tidy: z.number(),
});

export const traitNameSchema = z.enum(TRAIT_NAMES);

export const vec2Schema: z.ZodType<Vec2> = z.strictObject({ x: z.number(), z: z.number() });

const actionShape = {
  id: z.string(),
  label: z.string(),
  durationSeconds: z.number(),
  effects: needChangesSchema,
  tags: z.array(z.enum(ACTION_TAGS)),
};

export const actionDefSchema: z.ZodType<ActionDef> = z.strictObject(actionShape);

const freeActionDefSchema: z.ZodType<FreeActionDef> = z.strictObject({
  ...actionShape,
  where: z.enum(["here", "anywhere"]),
});

const worldObjectSchema: z.ZodType<WorldObject> = z.strictObject({
  id: z.string(),
  name: z.string(),
  position: vec2Schema,
  actions: z.array(actionDefSchema),
});

export const worldSchema: z.ZodType<World> = z.strictObject({
  halfSize: z.number(),
  objects: z.array(worldObjectSchema),
  freeActions: z.array(freeActionDefSchema),
});

const commitmentSchema: z.ZodType<Commitment> = z.strictObject({
  action: actionDefSchema,
  objectId: z.string().nullable(),
  target: vec2Schema,
});

/** `discriminatedUnion` picks the branch by `kind`, like the brain's `switch (activity.kind)`. */
const activitySchema: z.ZodType<Activity> = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("idle") }),
  z.strictObject({ kind: z.literal("moving"), commitment: commitmentSchema }),
  z.strictObject({
    kind: z.literal("performing"),
    commitment: commitmentSchema,
    remainingSeconds: z.number(),
  }),
]);

const decisionSchema: z.ZodType<Decision> = z.strictObject({
  actionId: z.string(),
  label: z.string(),
  objectId: z.string().nullable(),
  score: z.number(),
  breakdown: z.strictObject({
    helps: z.array(
      z.strictObject({
        need: needNameSchema,
        value: z.number(),
        urgency: z.number(),
        gain: z.number(),
        utility: z.number(),
      }),
    ),
    benefit: z.number(),
    personality: z.number(),
    sideEffects: z.number(),
    opportunity: z.number(),
    effort: z.number(),
    enjoyment: z.number().default(0), // added in M4
    boredom: z.number().default(0), // added in M4
    jitter: z.number(),
    travelSeconds: z.number(),
  }),
  runnerUp: z
    .strictObject({
      actionId: z.string(),
      label: z.string(),
      objectId: z.string().nullable(),
      score: z.number(),
    })
    .nullable(),
  boredOf: z.string().nullable().default(null), // added in M4
  decidedAtMs: z.number(),
});

export const petStateSchema: z.ZodType<PetState> = z.strictObject({
  name: z.string(),
  personality: personalitySchema,
  needs: needsSchema,
  position: vec2Schema,
  activity: activitySchema,
  lastDecision: decisionSchema.nullable(),
  recent: z
    .array(z.strictObject({ key: z.string(), atMs: z.number(), seconds: z.number() }))
    .default([]), // added in M4
});
