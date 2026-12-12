import type { BrainEvent, DigestFacts, PetState, World } from "@wubbo/brain";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/*
 * The database tables, as Drizzle definitions (≈ EF Core entity classes plus their
 * configuration). `pnpm --filter @wubbo/server db:generate` turns changes here into a SQL
 * migration in ../../drizzle.
 *
 * The pet's state and world are stored as JSON, not spread over many tables: they're nested
 * (an activity holds a commitment holds an action...) and only ever read and written whole.
 * See docs/decisions/0004-pet-state-as-json.md.
 */

/** One row per pet. There's only one for now, but nothing assumes that. */
export const pets = sqliteTable("pets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  /** The seed the pet's random number generator started from. */
  seed: integer("seed").notNull(),
  /** Where the generator is now, so a restart carries on the same sequence. */
  rngState: integer("rng_state").notNull(),
  /**
   * Real time (Unix ms) of 00:00 on the day the pet was born. The pet's clock is real time
   * minus this, so "day 3 14:05" means its third day, at 14:05 local time.
   */
  clockOriginMs: integer("clock_origin_ms").notNull(),
  /** How far the pet has been simulated, on its own clock. */
  simNowMs: real("sim_now_ms").notNull(),
  // `$type<T>()` tells TypeScript what the JSON holds. It's checked with Zod on the way out.
  state: text("state", { mode: "json" }).$type<PetState>().notNull(),
  world: text("world", { mode: "json" }).$type<World>().notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Everything that happened to a pet, in order. Feeds the log now, and memory in M4. */
export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    petId: integer("pet_id")
      .notNull()
      .references(() => pets.id),
    /** On the pet's clock. Events can land between whole milliseconds, hence `real`. */
    atMs: real("at_ms").notNull(),
    type: text("type").$type<BrainEvent["type"]>().notNull(),
    data: text("data", { mode: "json" }).$type<BrainEvent>().notNull(),
  },
  // Most queries are "the latest events for this pet".
  (table) => [index("events_pet_id_id_idx").on(table.petId, table.id)],
);

/**
 * Each pet's Daily Digests, one per time it went to sleep. In their own table because they
 * pile up for as long as the pet lives, and get listed newest first.
 */
export const digests = sqliteTable(
  "digests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    petId: integer("pet_id")
      .notNull()
      .references(() => pets.id),
    /** On the pet's clock: from waking until it fell asleep. */
    fromMs: real("from_ms").notNull(),
    toMs: real("to_ms").notNull(),
    title: text("title").notNull(),
    /** The write-up (plain, by code, for now). */
    text: text("text").notNull(),
    facts: text("facts", { mode: "json" }).$type<DigestFacts>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("digests_pet_id_id_idx").on(table.petId, table.id)],
);

/**
 * What visitors wish for with the sentence builder: one row per distinct wish (a sentence
 * shape and its words, e.g. "should" + "build-a-snowman"), with how many times it was asked.
 * A visitor counts once per wish per day, and there are only so many sentences the word list
 * can make (about 2,000), so this table stays small however much people ask.
 */
export const wishes = sqliteTable(
  "wishes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    petId: integer("pet_id")
      .notNull()
      .references(() => pets.id),
    /** The shape and word ids: "should:build-a-snowman". */
    key: text("key").notNull(),
    shape: text("shape").notNull(),
    words: text("words", { mode: "json" }).$type<string[]>().notNull(),
    /** How many times it was asked: once per visitor per day. */
    count: integer("count").notNull(),
    lastAskedAt: integer("last_asked_at", { mode: "timestamp_ms" }).notNull(),
    /** When an update made it come true (the world now offers it), or null if not yet. */
    grantedAt: integer("granted_at", { mode: "timestamp_ms" }),
  },
  (table) => [uniqueIndex("wishes_pet_id_key_idx").on(table.petId, table.key)],
);
