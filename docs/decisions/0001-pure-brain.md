# 1. Keep the brain pure and deterministic

- **Status:** accepted
- **Date:** 2026-12-02

## Context

The pet's mind (needs, utility scoring, personality, boredom, memory) is the heart of the project and the part most likely to have subtle bugs. It needs to run on the server (the 24/7 tick loop) and in the browser (early prototyping, and possibly previews later). Behaviour that depends on the real clock or `Math.random()` is hard to test and impossible to replay.

## Decision

`packages/brain` is pure TypeScript with no dependencies and no I/O:

- Time comes in as arguments (`dtSeconds`, `nowMs`). The brain never reads the clock.
- Randomness comes from a seeded RNG passed in. The brain never calls `Math.random()`.
- It never touches the network, files, a database or the console. It returns new state and events; the caller decides what to do with them.

This is enforced, not just agreed:

- `packages/brain/tsconfig.json` only includes the ES standard library: no DOM and no Node types, so `setTimeout`, `fetch`, `process` or `console` don't compile.
- ESLint rules in `eslint.config.js` reject `Math.random()`, `Date.now()`, `new Date()` and any non-relative import in brain source files.

## Consequences

- The same seed and inputs always produce the same result, so tests are exact and a whole simulated day can be replayed from a seed.
- The brain runs unchanged in Node and in the browser.
- Callers (the server's tick loop, the web app) own the clock, the RNG seed and persistence, which adds a little wiring there.
