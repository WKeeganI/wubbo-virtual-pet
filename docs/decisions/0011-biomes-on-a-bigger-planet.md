# 11. Biomes on a bigger planet

- **Status:** accepted
- **Date:** 2026-12-04

## Context

The planet was one biome: grassy woods with meadows round Wubbo's garden. We want places to explore: a small town, a forest, a beach and lake, a desert and snow. (A neon city planet was tried first, as world versions 7 and 8, and reverted: in the browser it didn't look good.)

At 60 m in radius there wasn't room. The town has to reach about 34 m from home to hold the house, shed, pond and the rest, which left only about 12 m of forest between town and snow. 100 m had felt too big back when you could zoom out to see the whole planet (ADR 9). Since then, walking is the only view (ADR 10), so size means room to explore.

## Decision

**The planet is 100 m in radius** (about 628 m round, world version 9; 7 and 8 are skipped so no city save is mistaken for this layout). Wubbo's home layout doesn't change. Everything else scales with the planet.

**Biomes are a pure function of position** (`packages/brain/src/biomes.ts`): `biomeAt(point)`, laid out like a little Earth.

| Biome  | Where                                              | Share |
| ------ | -------------------------------------------------- | ----- |
| Snow   | above 62° latitude, both poles                     | 12%   |
| Town   | within 34 m of home                                | 3%    |
| Lake   | a circle 14 m in radius, 60 m east of home         | 0.5%  |
| Beach  | a 7 m ring of sand round the lake                  | 0.5%  |
| Desert | 95 m round a point on the equator, on the far side | 21%   |
| Forest | everywhere else                                    | 63%   |

Each edge (except the lake's water, which must match the obstacle) wobbles by a smooth, fixed function of position: a couple of slow sine waves and a quicker one. So borders bend naturally, but a spot is always the same biome on every machine.

**Each biome grows its own things.**

- The lake is a single round obstacle the pet walks round, too high to jump over, so visitors can't walk on water.
- The town has about 10 cottages, set 17–31 m from home, clear of the trails and facing home, plus a few trees and hedges.
- The forest has the garden's groves, bushes and lone trees, at the same density.
- The beach has palms, scattered round the shore, because random spots over the whole planet almost never land on a beach that small.
- The desert has cacti, the snow has snowy pines (in clumps and alone), and rocks lie everywhere but town.
- Long grass for hiding grows in the forest and round the edge of town.

**The web reads the same map.** The ground is a faceted sphere: every triangle is one flat colour, the biome at its middle with a touch of random shade, for a cosy low-poly patchwork. The lake is a curved sheet of water just above the ground. Flowers grow only in town and forest, pebbles only in forest, beach and desert. The corner map paints its ground by biome on a 24 × 24 grid. In local mode, `?local&biome=desert` starts the throwaway pet (and so you) well inside a biome.

## Consequences

- About 4,200 obstacles. Laying them out takes about 90 ms and building the route-finding grid about 60 ms (Mac, once at start-up; perhaps 2–3 s on a Pi 3). A walk from home to the desert or the snow is about 350 m, and every biome but the lake can be reached.
- In the browser, the forest (the densest place) draws at 60 fps with about 27 draw calls and 81k triangles, below the garden's 41 draws, because only what's near is drawn.
- The town is fixed in size, so it's a small part of a big planet. Adding to it later (a square, shops, paths) is local work.
- Biomes are only in the brain's layout and the ground's colours. The pet doesn't care which biome it's in yet: no actions are tied to sand or snow. That's open for later (swimming, building a snowman).
- The desert reaches about 54° latitude on the far side, close to the snow. A desert by the snow is a little odd, but at that distance from home it's easy to change.
