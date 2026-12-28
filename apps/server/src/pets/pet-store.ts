import {
  alwaysOffered,
  canDo,
  checkSaid,
  digestTitle,
  wishText,
  writeDigest,
  type BrainEvent,
  type PetState,
  type World,
} from "@wubbo/brain";
import { digestFactsSchema, petStateSchema, worldSchema, type DigestEntry } from "@wubbo/shared";
import { fromFlatSave } from "./world-upgrade.ts";
import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { digests, events, pets, wishes } from "../db/schema.ts";

/**
 * One digest per day of the pet's life, newest first: where an older save has two for the same
 * day (before the guard in `save`), the one covering more of the day is kept. Digests with no
 * day number (from before days were counted) are all kept.
 */
export function onePerDay(entries: readonly DigestEntry[]): DigestEntry[] {
  const span = (entry: DigestEntry) => entry.facts.toMs - entry.facts.fromMs;
  const best = new Map<number, DigestEntry>();
  for (const entry of entries) {
    const { day } = entry.facts;
    if (day <= 0) continue;
    const kept = best.get(day);
    if (!kept || span(entry) > span(kept)) best.set(day, entry);
  }
  return entries.filter((entry) => entry.facts.day <= 0 || best.get(entry.facts.day) === entry);
}

/**
 * How long events are kept, on the pet's clock. They only refill the log after a restart (its
 * memories and digests live elsewhere), and there are a few hundred a day, about 1 KB each: so
 * each night, when a day ends, older ones are cleared and the database stays small on the SD card.
 */
export const KEEP_EVENTS_MS = 7 * 24 * 3_600_000;

/** A pet as saved: its state plus everything needed to carry on exactly where it left off. */
export interface StoredPet {
  readonly id: number;
  readonly seed: number;
  readonly rngState: number;
  readonly clockOriginMs: number;
  readonly simNowMs: number;
  readonly state: PetState;
  readonly world: World;
}

export type NewPet = Omit<StoredPet, "id">;

export interface PetStore {
  /** The first pet, or null if there isn't one yet. */
  loadFirst(): StoredPet | null;
  create(pet: NewPet, nowMs: number): StoredPet;
  /**
   * Saves the pet and appends its new events, all or nothing. A day that ended among them
   * becomes a Daily Digest.
   */
  save(pet: StoredPet, newEvents: readonly BrainEvent[], nowMs: number): void;
  /** The pet's latest events, oldest first; only those of `type`, if given ("heard"). */
  recentEvents(petId: number, limit: number, type?: BrainEvent["type"]): BrainEvent[];
  /** The pet's latest Daily Digests, newest first. */
  recentDigests(petId: number, limit: number): DigestEntry[];
  /** Counts one more asking of a wish (a sentence shape and its words). */
  countWish(petId: number, wish: SavedWish, nowMs: number): void;
  /** The most-asked wishes, most first (then most recent). */
  topWishes(petId: number, limit?: number): WishCount[];
  /**
   * Marks as granted the wishes `world` now offers (an update added what they ask for), and
   * returns them: what each is about, and how many asked.
   */
  grantWishes(petId: number, world: World, nowMs: number): GrantedWish[];
  /**
   * Drops saved "wishes" for things its world has always offered (suggestions it could
   * already do, saved before those stopped counting as wishes). Returns how many.
   */
  dropStandingWishes(petId: number, world: World): number;
}

export interface GrantedWish {
  /** "a castle in the deep forest" */
  readonly about: string;
  readonly count: number;
}

/** A wish as visitors said it: a sentence shape and its words' ids. */
export interface SavedWish {
  readonly shape: string;
  readonly words: readonly string[];
}

export interface WishCount extends SavedWish {
  readonly count: number;
  /** Real time (Unix ms). */
  readonly lastAskedAt: number;
  /** When it came true (real time), or null if it hasn't yet. */
  readonly grantedAt: number | null;
}

/** "should:build-a-snowman", the same for the same wish every time. */
export function wishKey(wish: SavedWish): string {
  return `${wish.shape}:${wish.words.join("+")}`;
}

/**
 * All the SQL lives here, behind a small interface (≈ a repository in C#). The rest of the
 * server never sees Drizzle, so swapping the database or the driver touches one file.
 * node:sqlite is synchronous, so these are plain calls, not promises: on a single small
 * SQLite file a write takes well under a millisecond.
 */
export function createPetStore(db: Database): PetStore {
  /**
   * The world each pet's row holds, as last read or written. The world is big (every house,
   * tree and rock: about 700 KB) and doesn't change while the pet lives in it, only when a
   * new starter world replaces it. Rewriting it every save was most of what went to the SD
   * card, so a save writes it only when it's a different world from this one. (Compared by
   * reference: the brain never changes a world in place, it makes a new one.)
   */
  const worldInRow = new Map<number, World>();
  const remember = (pet: StoredPet): StoredPet => {
    worldInRow.set(pet.id, pet.world);
    return pet;
  };

  /** JSON from the database is checked like any other input: it may predate a brain change. */
  function toStoredPet(row: typeof pets.$inferSelect): StoredPet {
    // A save from the flat garden is turned round first (see world-upgrade.ts).
    const saved = fromFlatSave(row.state, row.world);
    return {
      id: row.id,
      seed: row.seed,
      rngState: row.rngState,
      clockOriginMs: row.clockOriginMs,
      simNowMs: row.simNowMs,
      state: petStateSchema.parse(saved.state),
      world: worldSchema.parse(saved.world),
    };
  }

  return {
    loadFirst() {
      const row = db.select().from(pets).orderBy(asc(pets.id)).limit(1).get();
      return row ? remember(toStoredPet(row)) : null;
    },

    create(pet, nowMs) {
      const row = db
        .insert(pets)
        .values({
          ...pet,
          name: pet.state.name,
          createdAt: new Date(nowMs),
          updatedAt: new Date(nowMs),
        })
        .returning()
        .get();
      return remember(toStoredPet(row));
    },

    save(pet, newEvents, nowMs) {
      db.transaction((tx) => {
        tx.update(pets)
          .set({
            name: pet.state.name,
            rngState: pet.rngState,
            simNowMs: pet.simNowMs,
            state: pet.state,
            ...(worldInRow.get(pet.id) === pet.world ? {} : { world: pet.world }),
            updatedAt: new Date(nowMs),
          })
          .where(eq(pets.id, pet.id))
          .run();
        if (newEvents.length > 0) {
          tx.insert(events)
            .values(
              newEvents.map((event) => ({
                petId: pet.id,
                atMs: event.atMs,
                type: event.type,
                data: event,
              })),
            )
            .run();
        }
        for (const event of newEvents) {
          if (event.type !== "dayEnded") continue;
          // One digest a day, whatever happens (the brain shouldn't make two, but an update in
          // the night once woke the pet and it went back to bed: a second "day").
          const latest = tx
            .select({ facts: digests.facts })
            .from(digests)
            .where(eq(digests.petId, pet.id))
            .orderBy(desc(digests.id))
            .limit(1)
            .get();
          if (event.digest.day > 0 && latest?.facts.day === event.digest.day) continue;
          // Written with the name the pet had when the day ended.
          tx.insert(digests)
            .values({
              petId: pet.id,
              fromMs: event.digest.fromMs,
              toMs: event.digest.toMs,
              title: digestTitle(pet.state.name),
              text: writeDigest(event.digest, pet.state.name),
              facts: event.digest,
              createdAt: new Date(nowMs),
            })
            .run();
          // The nightly clear-out: events from more than a week ago (see KEEP_EVENTS_MS).
          tx.delete(events)
            .where(and(eq(events.petId, pet.id), lt(events.atMs, event.atMs - KEEP_EVENTS_MS)))
            .run();
        }
      });
      // Only once the save has gone through: a failed one is tried again, world and all.
      worldInRow.set(pet.id, pet.world);
    },

    recentEvents(petId, limit, type) {
      const rows = db
        .select({ data: events.data })
        .from(events)
        .where(type ? and(eq(events.petId, petId), eq(events.type, type)) : eq(events.petId, petId))
        .orderBy(desc(events.id))
        .limit(limit)
        .all();
      // Events are only written by this server, from the brain's own types, so they're
      // trusted here. They're only used to refill the log (memory lives in the pet's state).
      return rows.map((row) => row.data).reverse();
    },

    countWish(petId, wish, nowMs) {
      // An upsert (≈ EF Core's ExecuteUpdate after a failed insert, in one statement): a new
      // wish gets a row, a known one gets one more.
      db.insert(wishes)
        .values({
          petId,
          key: wishKey(wish),
          shape: wish.shape,
          words: [...wish.words],
          count: 1,
          lastAskedAt: new Date(nowMs),
        })
        .onConflictDoUpdate({
          target: [wishes.petId, wishes.key],
          set: { count: sql`${wishes.count} + 1`, lastAskedAt: new Date(nowMs) },
        })
        .run();
    },

    topWishes(petId, limit) {
      const query = db
        .select({
          shape: wishes.shape,
          words: wishes.words,
          count: wishes.count,
          lastAskedAt: wishes.lastAskedAt,
          grantedAt: wishes.grantedAt,
        })
        .from(wishes)
        .where(eq(wishes.petId, petId))
        .orderBy(desc(wishes.count), desc(wishes.lastAskedAt), asc(wishes.id));
      return (limit === undefined ? query : query.limit(limit)).all().map((row) => ({
        ...row,
        lastAskedAt: row.lastAskedAt.getTime(),
        grantedAt: row.grantedAt?.getTime() ?? null,
      }));
    },

    dropStandingWishes(petId, world) {
      const rows = db
        .select({ id: wishes.id, shape: wishes.shape, words: wishes.words })
        .from(wishes)
        .where(eq(wishes.petId, petId))
        .all();
      let dropped = 0;
      for (const row of rows) {
        const sentence = checkSaid(row);
        if ("error" in sentence || sentence.shape.purpose !== "wish") continue;
        const [first, place] = sentence.words;
        if (!first || !alwaysOffered(first, world, place)) continue;
        db.delete(wishes).where(eq(wishes.id, row.id)).run();
        dropped++;
      }
      return dropped;
    },

    grantWishes(petId, world, nowMs) {
      const rows = db
        .select({
          id: wishes.id,
          shape: wishes.shape,
          words: wishes.words,
          count: wishes.count,
          grantedAt: wishes.grantedAt,
        })
        .from(wishes)
        .where(eq(wishes.petId, petId))
        .all();
      const granted: GrantedWish[] = [];
      for (const row of rows) {
        const sentence = checkSaid(row);
        // Only wishes for something new: not removals, and not a word since dropped.
        if ("error" in sentence || sentence.shape.purpose !== "wish") continue;
        const [first, place] = sentence.words;
        // Something it could always do was never a wish (see dropStandingWishes).
        if (!first) continue;
        if (row.grantedAt !== null) {
          // Older versions granted a thing anywhere if it existed somewhere. Keep the votes.
          if (place && canDo(first, world) && !canDo(first, world, place)) {
            db.update(wishes).set({ grantedAt: null }).where(eq(wishes.id, row.id)).run();
          }
          continue;
        }
        if (!canDo(first, world, place) || alwaysOffered(first, world, place)) continue;
        db.update(wishes)
          .set({ grantedAt: new Date(nowMs) })
          .where(eq(wishes.id, row.id))
          .run();
        granted.push({ about: wishText(sentence), count: row.count });
      }
      return granted;
    },

    recentDigests(petId, limit) {
      const rows = db
        .select({ title: digests.title, text: digests.text, facts: digests.facts })
        .from(digests)
        .where(eq(digests.petId, petId))
        .orderBy(desc(digests.id))
        // Room for a few duplicate days saved before there was a guard (see `onePerDay`).
        .limit(limit * 2)
        .all()
        .map((row) => ({ ...row, facts: digestFactsSchema.parse(row.facts) }));
      return onePerDay(rows).slice(0, limit);
    },
  };
}
