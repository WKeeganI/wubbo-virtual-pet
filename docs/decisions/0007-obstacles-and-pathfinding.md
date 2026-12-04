# 7. A natural garden with obstacles, and the pet finds its way around them

- **Status:** accepted; its flat geometry (the square grid, the island) is superseded by [ADR 8](0008-a-round-world.md)
- **Date:** 2026-12-03

## Context

The garden was a 24 m square with six objects and nothing in the way, so the pet always walked in a straight line. We wanted a bigger, natural-looking world (groves, bushes, rocks, a house and a shed) where finding the pet takes some exploring. The page also has to stay fast on phones and on the Raspberry Pi's visitors.

Obstacles raise two problems: the pet has to get round them, and visitors walking in first person have to bump into them. Both need to agree on what's solid.

## Decision

**Obstacles live in the brain's `World`** (`world.ts`): circles (trees, bushes, rocks) and boxes (buildings), each with a `kind` so the scene knows what to draw. They're the one list everything reads: the pet's route-finding, walk-mode collisions in the web app, and the 3D scenery.

**The starter garden is generated**, from a fixed seed, so it's identical every time (`starter-world.ts`): 7 groves, bushes near them, scattered rocks, clearings around everything the pet uses, a forest beyond the pet's 48 m square, and **trails** kept clear from the central meadow to every object, so everything is always reachable. A test checks that every object can be reached from every other.

**Pathfinding** (`paths.ts`):

- The square is a grid of 0.5 m cells; a cell is blocked if the pet's 0.6 m radius would overlap an obstacle there.
- For each destination, a **distance map** (Dijkstra) records how far every cell is from it. Maps are computed once and memoised in WeakMaps keyed by the obstacle list.
- Scoring only needs a route's _length_: a lookup on the map (`travelDistance`), about 7 µs. The full route (walk downhill on the map, then straighten into a few direct legs) is worked out only for the option the pet picks.
- A commitment carries its remaining waypoints (`path`); `tick` walks waypoint to waypoint. Wandering picks random spots the pet can walk straight to.

**Buildings**: the pet's object for a building (the `house`, the `shed`) is just outside its door. Using it means going in. To the brain a building stays one solid box (the pet doesn't route around inside). The web app works out the rest from that box in one pure module (`apps/web/src/scene/buildings.ts`): which way the door faces, five walls with a doorway, and where the pet sits inside (on its bed in the house, at the workbench in the shed). The scenery draws those walls, walk-mode collisions use them, and the pet is placed at that spot, so all three agree. From above, the roof of the building the pet is in lifts off so you can watch it sleep; with the roof on (first person), a marker floats over it instead. A warm lamp in the house glows at night; only its brightness changes, never whether it's on, so the renderer doesn't rebuild its shaders.

**Long grass**: the world also has `meadows`, round patches of long grass that aren't solid. The pet has a free action, "hiding in the long grass" (`where: "long grass"`), that sends it to one of a few fixed spots deep in a patch. They're fixed rather than random so each spot's distance map is worked out once and reused, where a random spot would need a fresh map at every decision. Hiding is a pastime like wandering: it restores nothing, so the pet hides because it enjoys it (playful pets most, lazy ones hardly ever), and its fun still runs down, so the ball still gets played. In the web app the grass is about 1,000 tufts in one `InstancedMesh` (about 30k triangles, one draw call, no shadows cast), and the wind sway, the parting around a visitor or a walking pet, and the rustle around a hiding pet all run in the vertex shader (TSL), so the CPU only updates a few numbers a frame.

**Saved pets** carry their world, so `World.version` was added: a pet in an older layout is moved into the current starter world when the server starts (`world-upgrade.ts`), keeping its needs, memories and clock.

**Keeping it light**: trees, bushes, rocks, flowers and pebbles are each one `InstancedMesh` (one draw call per kind, however many there are), shadows cover the area being looked at rather than the whole island, and fog hides the far edge. `?stats` shows frames per second, draw calls and triangles. The new world draws in about 44 calls (35k triangles) at 60 fps, against roughly 200 for the old, much smaller garden.

## Consequences

- One source of truth for what's solid; the pet, the visitor and the scenery can't disagree.
- The brain stays pure and fast: the whole brain test suite, week-long simulations included, still runs in about a second.
- Changing the layout means bumping `STARTER_WORLD_VERSION`; existing pets move into the new garden and forget what they were doing.
- Routes go cell by cell then straighten, so they're good but not perfectly optimal, and the pet doesn't avoid other moving things (there aren't any yet).
- The forest outside the pet's square is for visitors only: the pet never leaves its square.
