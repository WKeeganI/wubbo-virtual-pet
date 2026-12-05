# 8. A round world: Wubbo lives on a mini planet

- **Status:** accepted; the bird's-eye view and zooming out to the whole planet were removed by [ADR 10](0010-first-person-with-a-corner-map.md); the planet's size, route-finding and drawing were changed for a 100 m planet by [ADR 9](0009-route-finding-for-a-big-planet.md)
- **Date:** 2026-12-03

## Context

Wubbo lived on a flat 48 m square with an island and a forest drawn round it. We wanted an actual small planet that visitors can walk all the way round and come back to where they started. We also wanted the brain itself round, so Wubbo can roam the whole planet, not just a patch on top. We considered keeping the brain flat and wrapping its square onto a sphere for drawing only. That would have been far less work, but Wubbo could never leave his patch and things near its edge would be squashed.

## Decision

**Positions are points on a planet** (`packages/brain/src/planet.ts`): a `Point` is `{x, y, z}` in metres from the planet's centre, with y towards the north pole. Every point on the surface is the radius from the centre, so the radius travels with the point. Distances are along the surface (great circles), and directions on the ground are compass bearings. `distance` and `moveTowards` kept their names, so the tick and the scorer barely changed. The planet is 20 m in radius, about 125 m round.

**Route-finding uses a cube-sphere grid** (`sphere-grid.ts`). Picture a cube inside the planet, each of its 6 faces cut into squares, blown up to fill the sphere. Cells come out about 0.5 m everywhere (spaced by angle, not evenly along the face). A point's cell is a little arithmetic, and each cell's neighbours (including across the cube's edges) are worked out once. Dijkstra distance maps, walking downhill and straightening (ADR 7) then work as before, over cells on a ball. "Straight" means along a great circle.

**Obstacles and meadows sit at points.** Circles have a radius in metres along the ground. Boxes (buildings) have a centre, a compass bearing for their front, and half-sizes across and front to back.

**Day and night stay on Wubbo's clock, everywhere on the planet.** He sleeps at his night wherever he is. The sky is drawn relative to where you're looking (below).

**The web app turns the planet, not the camera** (`garden-scene.ts`). Whatever spot you're watching or standing on is kept at the very top of the planet, with its centre straight below. Near you the ground is flat, y is up and the ground is at y = 0, just like the flat garden, so the orbit-controls camera, walking (`movement.ts`), the sky, the lights and the shadows all work unchanged. Walking or sliding the view rolls the planet under you by the shortest turn, which keeps your heading steady. Models are still built as if on flat ground and stood on the planet at their spot (`planet-frame.ts`). Zoom right out and you see the whole planet floating in the sky.

**What's round the back isn't drawn** (`horizon.ts`). The renderer skips what's outside the camera's view, but not what the planet hides. Buildings, the objects and each meadow's grass (one batch per meadow) are switched off once they're past the horizon. That took the planet from 86 draw calls and about 100k triangles to 37–69 draws and about 60k triangles, at 60 fps.

**Saved pets move onto the planet.** A save from the flat garden (`{x, z}` positions) is turned round before it's checked against the schemas. The pet moves into the round starter world (version 4), back home and idle, and keeps its needs, memories, likes and clock (`world-upgrade.ts`).

## Consequences

- Wubbo can go anywhere on the planet, and visitors can walk right round it. The brain is still pure and fast: a simulated week takes about 0.4 s, the grid builds once in about 60 ms, and a new route map takes about 7 ms.
- The route grid has about 24,600 cells against the flat garden's 9,200, and its cache holds up to about 6 MB. Both grow with the planet's surface area, so a much bigger planet costs memory and start-up time on the Pi.
- Models are flat and the ground isn't, so a building needs a footing to hide the gap under its corners. Very large flat things would need more care.
- A few flat-world ideas are gone: the island and its edge, `World.halfSize`, `islandRadius`, and the forest "for visitors only" (the whole planet is the pet's).
- Supersedes the flat-geometry parts of ADR 7 (the square grid, the island and the forest beyond the square). Its ideas (one list of obstacles, distance maps, trails, memoising) carry on.
