# 21. The wish board

- **Status:** accepted
- **Date:** 2026-12-28

## Context

A visitor can ask for a castle in the desert even though there’s already one in the forest. We counted the two places separately, but used to grant both as soon as Wubbo could explore any castle.

## Decision

Use the same check when Wubbo replies, when a wish is counted and when an update grants it. A suggestion to do something matches the activity anywhere. A request for a thing in a place needs that activity there.

Most places match the biome at the object. The poles are the two snowy caps. The middle of town is within half the town radius of its centre, and deep forest is forest at least two town radii away. The big lake is the second lake. Fish belong in the water and sandcastles on the beach. “Every biome” means all five Wubbo can explore on foot.

**Most wanted** ranks the top ten open wishes by count, breaking ties by the latest request. **Granted** keeps the history in order of grant date. Both come from the existing wish counts. The public board leaves out removal requests, retired words and request times. Choosing **Wish too** fills in the builder, so sending it goes through the usual checks.

## Consequences

- On startup, a wish granted for the wrong place reopens with its votes intact. We can’t recover requests that were never counted.
- The mailbag can reconstruct grant announcements after a restart. A grant says the world changed. Wubbo still decides when to try it.
- Wubbo remembers experiences by activity. A ride from any station counts towards his opinion of trains. The board can say he’s ridden the train, but can’t say which stations he’s visited from those totals.
