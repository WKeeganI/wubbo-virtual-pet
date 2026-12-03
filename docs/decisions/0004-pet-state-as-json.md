# 4. Save the pet's state as JSON, and stream it with Server-Sent Events

- **Status:** accepted
- **Date:** 2026-12-03

## Context

The brain's `PetState` is nested: an activity is one of three shapes, a commitment holds a copy of an action, a decision holds a full score breakdown. The server needs to save it, load it back exactly, and send it to every open page about once a second.

## Decision

**Storage:** one row per pet, with the brain state and the world in JSON columns, next to plain columns for what the server itself needs (seed, RNG position, clock). Events go in their own table, one row each, with the event as JSON.

- Mapping the state to tables would mean several tables and joins for data that's only ever read and written whole, and a migration for every change to the brain's types.
- JSON coming out of the database is checked with the same Zod schemas as the API (`packages/shared`), so saved state from an older brain fails loudly instead of misbehaving.
- The RNG position is saved with the state. A pet that's stopped and restarted makes exactly the same choices as one that never stopped (there's a test for this).

**Live updates:** Server-Sent Events (`GET /api/v1/stream`), not WebSockets.

- Updates only flow one way, from the server to the page. Visitors' actions are ordinary `POST` requests.
- SSE is plain HTTP: it goes through proxies and Cloudflare Tunnel unchanged, and browsers reconnect by themselves.
- A page gets a full snapshot when it connects, then small messages: `tick` (the pet and its clock, every second), `world` (when something moves) and `log` (new log lines).
- The page treats five seconds without a message as a dead connection and reopens it, because a proxy can keep a connection open after the server behind it has gone.

## Consequences

- Querying inside the state (e.g. "pets whose hunger is below 20") needs SQLite's JSON functions. Nothing needs that yet.
- Every page gets the whole pet every second (about 2 KB). Fine for a handful of visitors; a public site with many could send only what changed.
- The events table grows by a few hundred rows a day. M4 (memory) will decide what's worth keeping long-term.
