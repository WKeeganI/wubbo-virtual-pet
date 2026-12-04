# 9. Route-finding and drawing for a big planet

- **Status:** accepted
- **Date:** 2026-12-04

## Context

The first round planet (ADR 8) was 20 m in radius. We wanted a big one: 100 m, about 630 m round, with 25 times the surface. The design didn't stretch that far. Each new destination got a distance map over the whole grid (at 100 m: 592,000 cells, about 140 ms per map and up to 150 MB of cached maps). The grid stored neighbour, distance and centre tables for every cell (about 70 MB). Blocking cells meant checking every obstacle for every cell. In the browser, every tree on the planet was drawn, round the back too. The Pi (1 GB) has to run the brain, and phones have to draw the planet.

## Decision

**A lean grid** (`sphere-grid.ts`). The cube-sphere cells stay (about 0.5 m), but the only thing stored per cell is whether it's blocked: one byte, about 0.6 MB at 100 m. A neighbour on the same face is next door in the numbering. Only the cells along the cube's edges (whose neighbours are on another face) keep a small table. Cell centres come from a precomputed row-spacing table, with no trigonometry per cell.

**Obstacles stamp the cells they cover** (`paths.ts`), spreading out from their own cell, so building the grid costs as much as the ground they cover, not cells × obstacles: about 75 ms for 5,600 obstacles.

**A\* on demand instead of whole-planet distance maps.** A route search runs from the goal back to the start, guided by the straight distance still to go, so it only looks at cells near the actual way, typically a few hundred. Running it from the goal means a walled-in goal (the usual reason there's no way) is found out quickly. Its working arrays are allocated once and stamped with a search number, so nothing is cleared between searches. Steps are measured as straight lines between cell centres (the same as along the surface, for half-metre cells). Costs are stored and compared at 32 bits, so a stored cost is exactly the one compared against.

**A search gives up after 80,000 cells.** A way that long counts as reachable at 1.5 times the straight distance, and the pet heads straight for it, finding the way properly once nearer. So a pet far from home is never stranded because the way back is long.

**Scoring stays cheap.** A clear straight line (the usual case) is just the surface distance. Otherwise searches are remembered by start cell and destination. Hiding spots are chosen from the nearest six, and only the one picked is checked for a way there.

**Thousands of obstacles are looked up by bucket.** "Which obstacles are near here?" (`obstaclesNear`) and laying out the planet use the cells of a coarse grid (about 8 m) as buckets, so they only look nearby.

**Only what's in sight is drawn** (`nearby-batch.ts`, `horizon.ts`). Trees, bushes, rocks, flowers and pebbles each stay one batch (one draw call per kind), but a batch only holds the copies over the horizon from the camera. Small things also have to be within 70 m. The batches are repacked when the camera has moved a few metres. Grass (one batch per meadow), buildings and objects are hidden past the horizon too. Grass beyond 110 m and tree shadows from high above are dropped.

**Wubbo's things stay near home**, within 25 m, so he isn't commuting across the planet. The rest is wild: about 3,800 trees, 1,100 bushes, 750 rocks and 120 meadows (starter world version 5).

## Consequences

- On this Mac: the planet lays out in about 90 ms and the grid builds in about 75 ms. A simulated week takes about 0.8 s, against 0.4 s on the 20 m planet. Route data is under 10 MB at 100 m.
- In the browser, 60 fps throughout:

  | View                                 | Draw calls | Triangles  |
  | ------------------------------------ | ---------- | ---------- |
  | Bird's-eye                           | about 51   | about 120k |
  | Zoomed right out to the whole planet | about 67   | about 150k |
  | Walking                              | about 26   | about 70k  |

- Very long routes are estimated rather than found exactly, which only matters far from home.
- The whole brain test suite now takes about 11 s, mostly the week-long simulations.
- After trying 100 m, it felt too big, so the starter planet is now 60 m in radius (about 377 m round, version 6), with the wilds scaled to match: about 1,350 trees, 400 bushes, 270 rocks and 44 meadows. Nothing above changed; it all just costs less.
