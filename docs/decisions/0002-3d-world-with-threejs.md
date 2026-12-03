# 2. Render the world in 3D with Three.js

- **Status:** accepted
- **Date:** 2026-12-02

## Context

The original plan drew the pet in 2D with Phaser 4 and listed 3D as a non-goal. The goal for the site has since become a small world you can look around in and watch the pet live in, which 3D does much better.

Only `apps/web` is affected. The brain, the server, the API and the database don't know how the world is drawn (see [ADR 1](0001-pure-brain.md)), so this choice can be revisited without touching them.

Options considered:

| Option            | For                                                                                                            | Against                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Phaser 4 (2D)     | Stable, fastest to build, pixel art is the easiest art to make                                                 | Not 3D; switching later means rewriting the web app and throwing away the art                |
| **Three.js**      | Largest web-3D ecosystem and community; WebGPU renderer with WebGL 2 fallback; small core; a widely used skill | A renderer, not a game engine: camera controls, movement and collisions are ours to assemble |
| React Three Fiber | Declarative 3D scenes in React, good HUD story                                                                 | Adds React on top of learning TypeScript and 3D; mid-way through a major version (v10 alpha) |
| Babylon.js        | Full engine: physics, GUI and an inspector built in                                                            | Smaller community; less common in job listings                                               |

## Decision

Use **Three.js** directly (no React), bundled by Vite.

- The pet starts as a placeholder blob and the objects as simple shapes, so the first 3D version is about as quick to build as a 2D one would have been.
- A third-person orbit camera around the pet first; a walk-around mode can come later.
- The HUD (need bars, current action, log, buttons) is plain HTML and CSS over the canvas, not drawn in 3D.
- Art comes later as low-poly models: free CC0 asset packs for the world and a custom wubbo model, compressed (`.glb` with Draco or Meshopt, KTX2 textures) to keep downloads small.

## Consequences

- 3D maths (vectors, cameras, transforms) becomes part of the learning curve.
- Art is the biggest cost. Low-poly style and asset packs keep it manageable.
- Pages are heavier than a 2D version; asset compression and a loading screen matter more.
- If 3D turns out to be the wrong call, only `apps/web` changes.
