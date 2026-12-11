# 18. A second lake, and his own boat

- **Status:** accepted
- **Date:** 2026-12-10

## Context

The planet had one small lake near town, with a rowing boat moored on its shore (ADR 12). We wanted a second, bigger lake, and Wubbo spawning a boat and riding it, as he spawns his bowl, tub and umbrella.

In simulation he never rowed at all, and never fished, on the old lake or the new. The boat was only weighed within 60 m, his ball (26 fun, on the spot) always beat it (18 fun, a walk away), and exploring kept his fun near 100 anyway.

## Decision

**A big lake** (21 m across the middle, against 14 m for the town's) about 95 m south-west of town, out in the forest between the town and the southern snow. It has its own beach, palms, berry bushes and bird trees. The biome map keeps `lake` (the town's) and gains `lakes` (all of them). Biomes, the layout, shore spots, the water's surface and the corner map all go through `lakes`. The world's `waters` lists both.

**His own boat, on any lake.** The moored boat object is gone. "Rowing its boat on the lake" is a free action at the nearest lake's shore (`where: "lakeside"`, like fishing). The scene pops his boat into the water there, rows it straight out, turns, and goes slowly round the lake (`rowingBoat` in `outings.ts`). Likes are kept by activity, so a pet that loved the old boat loves the new one.

**A treat, and a pastime.** A trip gives 30 fun (more than his ball, or he'd never bother), and it takes no effort to set off, like hiding in the long grass. He only weighs it with a lake within 60 m.

## Consequences

- **Boat trips:** over two simulated weeks, the mildly playful live Wubbo rows 6–13 times, an average pet 4–6. The big lake gets fewer trips than the town's, since it's further from everything else.
- **Fishing still never happens.** It loses to swimming and rowing at the shore. That's a tuning question for later.
- **Lakes are 1.5% of the planet**, up from about 0.6%.
- **Saved pets** move into world version 14, back in town once, keeping their needs, memories and likes.
