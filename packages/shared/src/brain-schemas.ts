import {
  ACTION_TAGS,
  FORMS,
  FEATURE_LIMIT,
  GROWTH_NIGHTS,
  HABIT_WINDOW,
  MAX_TRAIT,
  NEWBORN_LOOKS,
  type Looks,
  BIOMES,
  NEED_NAMES,
  TRAIT_NAMES,
  type Activity,
  type ActionDef,
  type Commitment,
  type Decision,
  type DigestFacts,
  type FreeActionDef,
  type Like,
  type Memory,
  type Moment,
  type Needs,
  type BiomeSpec,
  type Meadow,
  type Water,
  type Obstacle,
  type PetState,
  type Personality,
  type Today,
  type Point,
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

/** A place on the planet: metres from its centre (see the brain's planet.ts). */
export const pointSchema: z.ZodType<Point> = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});

const actionShape = {
  id: z.string(),
  label: z.string(),
  durationSeconds: z.number(),
  effects: needChangesSchema,
  tags: z.array(z.enum(ACTION_TAGS)),
  costsEffort: z.boolean().optional(),
  weather: z.enum(["rain", "snow"]).optional(),
  ride: z.strictObject({ to: z.string(), at: pointSchema }).optional(),
};

export const actionDefSchema: z.ZodType<ActionDef> = z.strictObject(actionShape);

const freeActionDefSchema: z.ZodType<FreeActionDef> = z.strictObject({
  ...actionShape,
  where: z.enum(["here", "anywhere", "long grass", "lakeside", "afar"]),
  openSkyOnly: z.boolean().optional(),
  addedIn: z.number().optional(),
  name: z.string().optional(),
});

const roamingSchema = z.strictObject({
  legs: z.array(z.array(pointSchema)),
  speed: z.number(),
  pauseSeconds: z.number(),
});

const worldObjectSchema: z.ZodType<WorldObject> = z.strictObject({
  id: z.string(),
  name: z.string(),
  position: pointSchema,
  roams: roamingSchema.optional(),
  actions: z.array(actionDefSchema),
  sheltered: z.boolean().optional(),
  addedIn: z.number().optional(),
});

const obstacleSchema: z.ZodType<Obstacle> = z.discriminatedUnion("shape", [
  z.strictObject({
    shape: z.literal("circle"),
    kind: z.string(),
    at: pointSchema,
    radius: z.number(),
    height: z.number(),
  }),
  z.strictObject({
    shape: z.literal("box"),
    kind: z.string(),
    at: pointSchema,
    facing: z.number(),
    halfWidth: z.number(),
    halfDepth: z.number(),
    height: z.number(),
  }),
]);

const meadowSchema: z.ZodType<Meadow> = z.strictObject({
  at: pointSchema,
  radius: z.number().positive(),
});

const waterSchema: z.ZodType<Water> = z.strictObject({
  at: pointSchema,
  radius: z.number().positive(),
});

const biomeSpecSchema: z.ZodType<BiomeSpec> = z.strictObject({
  radius: z.number().positive(),
  home: pointSchema,
  townRadius: z.number().positive(),
});

export const worldSchema: z.ZodType<World> = z.strictObject({
  version: z.number(),
  radius: z.number().positive(),
  objects: z.array(worldObjectSchema),
  freeActions: z.array(freeActionDefSchema),
  obstacles: z.array(obstacleSchema),
  streets: z.array(z.strictObject({ from: pointSchema, to: pointSchema })).optional(),
  meadows: z.array(meadowSchema),
  // Worlds saved before there was water have none (they're moved into the new world anyway).
  waters: z.array(waterSchema).default([]),
  biomes: biomeSpecSchema.optional(),
  railway: z.strictObject({ train: roamingSchema, stations: z.array(z.string()) }).optional(),
});

const commitmentSchema: z.ZodType<Commitment> = z.strictObject({
  action: actionDefSchema,
  objectId: z.string().nullable(),
  target: pointSchema,
  path: z.array(pointSchema),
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
    rhythm: z.number().default(0), // added with day and night
    weather: z.number().default(0), // added with the weather
    wanderlust: z.number().default(0), // added 10 Dec 2026
    nudge: z.number().default(0), // added 12 Dec 2026
    curiosity: z.number().default(0), // added 12 Dec 2026
    sighting: z.number().default(0), // added with the animals, 21 Dec 2026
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
  falling: z.enum(["none", "rain", "snow"]).default("none"), // added with the weather
  decidedAtMs: z.number(),
});

export const momentSchema: z.ZodType<Moment> = z.strictObject({
  atMs: z.number(),
  kind: z.enum(["activity", "visitor", "needLow", "needEmpty"]),
  key: z.string().nullable(),
  label: z.string(),
  feeling: z.number(),
});

export const likeSchema: z.ZodType<Like> = z.strictObject({
  key: z.string(),
  label: z.string(),
  like: z.number(),
});

const memorySchema: z.ZodType<Memory> = z.strictObject({
  shortTerm: z.array(momentSchema),
  longTerm: z.array(momentSchema),
  likes: z.array(likeSchema),
});

const needMomentSchema = z.strictObject({ need: needNameSchema, atMs: z.number() });
const biomeSchema = z.enum(BIOMES);
const weatherMomentSchema = z.strictObject({
  falling: z.enum(["rain", "snow"]),
  label: z.string(),
});
export const opinionSchema = z.enum(["loves", "likes", "meh", "notKeen", "curious"]);
const heardTodaySchema = z.strictObject({
  wishes: z.array(
    z.strictObject({
      about: z.string(),
      remove: z.boolean(),
      count: z.number(),
      opinion: opinionSchema.nullable(),
    }),
  ),
  kindWords: z.number(),
  questions: z.array(
    z.strictObject({ sentence: z.string(), answer: z.string(), count: z.number() }),
  ),
});
const wantedTodaySchema = z.strictObject({
  about: z.string(),
  count: z.number(),
  opinion: opinionSchema.nullable(),
});
const visitorsSchema = z.strictObject({
  feed: z.number(),
  pet: z.number(),
  throwBall: z.number(),
});

const todaySchema: z.ZodType<Today> = z.strictObject({
  startedMs: z.number().nullable(),
  biomeSeconds: z.partialRecord(biomeSchema, z.number().nonnegative()).default({}),
  previousDay: z.number().default(0), // added 10 Dec 2026; 0 lets the next digest through
  activities: z
    .array(
      z.strictObject({
        key: z.string(),
        label: z.string(),
        tags: z.array(z.enum(ACTION_TAGS)),
        count: z.number(),
        seconds: z.number(),
      }),
    )
    .default([]),
  lowNeeds: z.array(needMomentSchema).default([]),
  emptyNeeds: z.array(needMomentSchema).default([]),
  visitors: visitorsSchema.default({ feed: 0, pet: 0, throwBall: 0 }),
  // Added 10 Dec 2026 for the Daily Digest's story.
  metres: z.number().default(0),
  places: z.array(biomeSchema).default([]),
  firsts: z.array(biomeSchema).default([]),
  weather: z.array(weatherMomentSchema).default([]),
  heard: heardTodaySchema.default({ wishes: [], kindWords: 0, questions: [] }), // 11 Dec 2026
  spotted: z.array(z.string()).default([]), // 12 Dec 2026
  granted: z.array(z.strictObject({ about: z.string(), count: z.number() })).default([]),
});

/** The facts of one day, as the brain gathered them for the Daily Digest. */
export const digestFactsSchema: z.ZodType<DigestFacts> = z.strictObject({
  changes: z.array(z.string()).default([]),
  day: z.number().default(0), // added with day and night; 0 means unknown
  fromMs: z.number(),
  toMs: z.number(),
  meals: z.number(),
  sleptSeconds: z.number(),
  activities: z.array(
    z.strictObject({ label: z.string(), count: z.number(), seconds: z.number() }),
  ),
  lowNeeds: z.array(needMomentSchema),
  emptyNeeds: z.array(needMomentSchema),
  visitors: visitorsSchema,
  highlights: z.array(momentSchema),
  favourite: likeSchema.nullable(),
  newFavourite: z.boolean(),
  // Added 10 Dec 2026 for the Daily Digest's story; older digests read as a day without them.
  metres: z.number().default(0),
  places: z.array(biomeSchema).default([]),
  firsts: z.array(biomeSchema).default([]),
  weather: z.array(weatherMomentSchema).default([]),
  tried: z.array(z.string()).default([]),
  rare: z.array(z.strictObject({ label: z.string(), count: z.number() })).default([]),
  opinions: z.array(z.strictObject({ label: z.string(), likes: z.boolean() })).default([]),
  longing: z
    .strictObject({ biome: biomeSchema, days: z.number().nullable() })
    .nullable()
    .default(null),
  milestones: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("walked"), km: z.number() }),
        z.strictObject({ kind: z.literal("activity"), label: z.string(), count: z.number() }),
      ]),
    )
    .default([]),
  // Added 11 Dec 2026 with the sentence builder.
  mostWanted: wantedTodaySchema.nullable().default(null),
  leastWanted: wantedTodaySchema.nullable().default(null),
  kindWords: z.number().default(0),
  topQuestion: z
    .strictObject({ sentence: z.string(), answer: z.string() })
    .nullable()
    .default(null),
  spotted: z.array(z.string()).default([]), // 12 Dec 2026
  granted: z.array(z.strictObject({ about: z.string(), count: z.number() })).default([]),
});

const trait = z.int().min(0).max(MAX_TRAIT);
const looksSchema: z.ZodType<Looks> = z
  .strictObject({
    form: z.enum(FORMS).nullable(),
    recentHabits: z.array(z.enum(FORMS)).max(HABIT_WINDOW).default([]),
    nights: z.int().nonnegative(),
    growth: z.partialRecord(z.enum(FORMS), trait),
    desertSeconds: z.number().nonnegative(),
    pastFeatures: z.array(z.enum(FORMS)).max(FORMS.length).default([]),
    features: z
      .array(
        z.strictObject({
          kind: z.enum(FORMS),
          stage: z.int().min(1).max(GROWTH_NIGHTS),
        }),
      )
      .max(FEATURE_LIMIT),
  })
  .refine(({ features, pastFeatures, recentHabits, form }) => {
    if (!form && recentHabits.length) return false;
    const earned = [...pastFeatures, ...features.map((part) => part.kind)];
    return new Set(earned).size === earned.length;
  });

export const petStateSchema: z.ZodType<PetState> = z.strictObject({
  looks: looksSchema.default(NEWBORN_LOOKS),
  name: z.string(),
  personality: personalitySchema,
  needs: needsSchema,
  position: pointSchema,
  activity: activitySchema,
  lastDecision: decisionSchema.nullable(),
  recent: z
    .array(
      z.strictObject({
        key: z.string(),
        atMs: z.number(),
        seconds: z.number(),
        at: pointSchema.optional(), // added when Wubbo started roaming
      }),
    )
    .default([]), // added in M4
  memory: memorySchema.default({ shortTerm: [], longTerm: [], likes: [] }), // added in M4
  today: todaySchema.default({
    startedMs: null,
    previousDay: 0,
    biomeSeconds: {},
    activities: [],
    lowNeeds: [],
    emptyNeeds: [],
    visitors: { feed: 0, pet: 0, throwBall: 0 },
    metres: 0,
    places: [],
    firsts: [],
    weather: [],
    heard: { wishes: [], kindWords: 0, questions: [] },
    spotted: [],
    granted: [],
  }), // added in M4
  travels: z
    .strictObject({
      biome: biomeSchema.nullable(),
      arrivedMs: z.number(),
      // partialRecord ≈ a Dictionary<Biome, double> that may leave keys out.
      lastSeen: z.partialRecord(biomeSchema, z.number()),
    })
    .default({ biome: null, arrivedMs: 0, lastSeen: {} }), // added 10 Dec 2026
  lifetime: z
    .strictObject({
      metres: z.number(),
      // record ≈ a Dictionary<string, { count, label }>.
      activities: z.record(z.string(), z.strictObject({ count: z.number(), label: z.string() })),
    })
    .default({ metres: 0, activities: {} }), // added 10 Dec 2026
  nudges: z
    .array(z.strictObject({ activity: z.string(), strength: z.number(), untilMs: z.number() }))
    .default([]), // added 12 Dec 2026
  // Pets saved before this was added had last known world 14, so they notice what's new in 15.
  discoveries: z
    .strictObject({
      seenWorld: z.number(),
      curious: z.array(z.strictObject({ id: z.string(), label: z.string(), untilMs: z.number() })),
    })
    .default({ seenWorld: 14, curious: [] }), // added 12 Dec 2026
});
