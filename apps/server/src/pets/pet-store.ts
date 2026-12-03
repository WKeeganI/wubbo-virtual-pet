import type { BrainEvent, PetState, World } from "@wubbo/brain";
import { petStateSchema, worldSchema } from "@wubbo/shared";
import { asc, desc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { events, pets } from "../db/schema.ts";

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
  /** Saves the pet and appends its new events, all or nothing. */
  save(pet: StoredPet, newEvents: readonly BrainEvent[], nowMs: number): void;
  /** The pet's latest events, oldest first. */
  recentEvents(petId: number, limit: number): BrainEvent[];
}

/**
 * All the SQL lives here, behind a small interface (≈ a repository in C#). The rest of the
 * server never sees Drizzle, so swapping the database or the driver touches one file.
 * node:sqlite is synchronous, so these are plain calls, not promises: on a single small
 * SQLite file a write takes well under a millisecond.
 */
export function createPetStore(db: Database): PetStore {
  /** JSON from the database is checked like any other input: it may predate a brain change. */
  function toStoredPet(row: typeof pets.$inferSelect): StoredPet {
    return {
      id: row.id,
      seed: row.seed,
      rngState: row.rngState,
      clockOriginMs: row.clockOriginMs,
      simNowMs: row.simNowMs,
      state: petStateSchema.parse(row.state),
      world: worldSchema.parse(row.world),
    };
  }

  return {
    loadFirst() {
      const row = db.select().from(pets).orderBy(asc(pets.id)).limit(1).get();
      return row ? toStoredPet(row) : null;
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
      return toStoredPet(row);
    },

    save(pet, newEvents, nowMs) {
      db.transaction((tx) => {
        tx.update(pets)
          .set({
            name: pet.state.name,
            rngState: pet.rngState,
            simNowMs: pet.simNowMs,
            state: pet.state,
            world: pet.world,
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
      });
    },

    recentEvents(petId, limit) {
      const rows = db
        .select({ data: events.data })
        .from(events)
        .where(eq(events.petId, petId))
        .orderBy(desc(events.id))
        .limit(limit)
        .all();
      // Events are only written by this server, from the brain's own types, so they're
      // trusted here; they're display-only until M4 gives them a schema and a purpose.
      return rows.map((row) => row.data).reverse();
    },
  };
}
