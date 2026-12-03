import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";

/** The migrations drizzle-kit writes; applied on start-up. */
const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

export type Database = NodeSQLiteDatabase & { $client: DatabaseSync };

/**
 * Opens (or creates) the SQLite file and brings its tables up to date.
 * Pass ":memory:" for a throwaway database, as the tests do.
 */
export function openDatabase(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const client = new DatabaseSync(path);
  // WAL lets reads carry on while a write is in progress, and writes less often to the disk
  // (kinder to a Raspberry Pi's SD card). Foreign keys are off by default in SQLite.
  client.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const db = drizzle({ client });
  const failure = migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  if (failure) throw new Error(`Database migration failed: ${JSON.stringify(failure)}`);
  return db;
}
