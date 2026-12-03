# 3. Store pets in SQLite, through Drizzle 1.0 on node:sqlite

- **Status:** accepted
- **Date:** 2026-12-03

## Context

From M3 the pet lives on a server and has to survive restarts. The server is meant to run in Docker on a small machine: a Raspberry Pi 3B (1 GB RAM, microSD card) to start, maybe a cloud server later. One file of data that can be copied between the two is ideal.

SQLite is the obvious database for that. The open questions were which driver and whether to use an ORM:

| Option                                         | For                                                                                                  | Against                                                                                                  |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Drizzle 1.0 RC + `node:sqlite`**             | Typed, SQL-like queries and generated migrations; Node's built-in driver, so nothing native to build | A release candidate: each RC so far has had breaking changes                                             |
| Drizzle 0.45 (stable) + `sqlite-proxy` adapter | Stable ORM, still no native code                                                                     | ~20 lines of our own adapter to maintain and later delete; a 0.45 → 1.0 upgrade to do anyway             |
| Drizzle 0.45 + `better-sqlite3`                | Stable and widely used                                                                               | A native C++ add-on: needs prebuilt binaries (or a compiler) for every platform the Docker image targets |
| Plain `node:sqlite`, no ORM                    | No dependencies at all                                                                               | Hand-written SQL and migrations, untyped rows                                                            |

Drizzle's `node:sqlite` driver only exists in the 1.0 line (since 1.0.0-beta.17). 1.0 has been in release candidates since April 2026 with no stable date. Its open SQLite bugs (December 2026) are mostly in `drizzle-kit pull` and `push` (introspecting and syncing an existing database), which this project doesn't use. `node:sqlite` itself is a release candidate in Node 26.

## Decision

Use **Drizzle `1.0.0-rc.6`**, pinned to that exact version (no `^`), with Node's built-in `node:sqlite` driver.

- All queries live in `apps/server/src/pets/pet-store.ts` behind a small interface; the schema and connection are in `apps/server/src/db/`. Nothing else in the server imports Drizzle.
- Schema changes go through `drizzle-kit generate`; the server applies pending migrations on start-up.
- Tests run against a real in-memory SQLite database with the real migrations, so an upgrade that breaks something fails a test.
- Writes are batched (every 30 seconds, and on shutdown), not one per tick, to spare an SD card.

## Consequences

- No native add-ons anywhere in the server, so the Docker image builds the same way for `linux/amd64` and `linux/arm64`.
- Upgrading Drizzle is a deliberate step: read the release notes, bump the pin, run the tests. Expect a few small changes when 1.0 goes stable.
- A crash can lose up to 30 seconds of the pet's life. A clean stop (Ctrl+C, `docker stop`) saves first.
- If Drizzle 1.0 causes real trouble, the fallback is the 0.45 + `sqlite-proxy` option above, which changes only `pet-store.ts` and `db/`.
