# 10. First person only, with a corner map

- **Status:** accepted
- **Date:** 2026-12-04

## Context

The planet had two views: bird's-eye (an orbiting camera that followed Wubbo and could zoom out to the whole planet) and first person (walking about). Bird's-eye was the costly one. Seeing far meant drawing a lot: up to about 67 draw calls and 150k triangles with the planet in view. It also meant a lot of code: orbit controls, sliding and zooming the view, a glide between views, fog and shadows that changed with zoom, and a roof that lifted off. We want to spend the drawing budget on detail near you instead (denser grass, more props, later a town and biomes). The catch: a visitor who lands in first person has to find Wubbo, and on a phone some would give up.

## Decision

**Walking is the only view.** The bird's-eye camera, `OrbitControls`, the glide, following, the view and "Follow" buttons, the V key and the roof lifting are gone. The marker over the roof stays, to show from outside that he's indoors; you walk in to see him.

**Visitors start next to Wubbo** (`player/start-spot.ts`): a few steps in front of him, on open ground, with nothing between you, facing him. Indoors, he faces out of the door, so you start outside the door looking in at his bed. **Find** (F) takes you back there any time.

**A corner map** (`hud/minimap.ts`, maths in `hud/minimap-maths.ts`). A small round 2D canvas map of the ground within 40 m, turned so the way you face is up, like a satnav. It shows trees, bushes and rocks as dots, meadows, the pond, the house and the shed. Wubbo is a teal dot, or, when he's further off, an arrow on the edge pointing his way. "N" on the rim shows north. It's redrawn ten times a second from what's near you, with no 3D cost. Touches and clicks go through it to the world.

**Only what's near is drawn**:

- the camera stops at 150 m, with fog from 30 to 85 m;
- flowers and pebbles out to 40 m, grass out to 60 m;
- the shadow area shrinks to 14 m around you, which makes shadows sharper.

On a phone, both HUD cards start folded, so you can see where you're walking.

## Consequences

- Walking costs about 26–30 draw calls and 55–105k triangles (the high end is a meadow's grass right in front of you), against 40–50 draws before. That leaves room for more detail near you.
- You can no longer see the whole planet at once. The map shows what's near you, not the whole planet.
- Less code: the bird's-eye camera, its controls and its keyboard handling are gone.
