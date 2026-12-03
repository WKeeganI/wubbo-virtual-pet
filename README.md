# Wubbo

[![CI](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml)

An autonomous virtual pet that lives on a website, 24/7. A wubbo has needs (hunger, energy, fun, social, hygiene), a personality, gets bored of doing the same thing, and remembers what happened to it. It decides what to do on its own. An optional AI model can advise its brain and write a Daily Digest of its day, but the pet always makes its own choices and runs fine without AI.

> **Status:** early development. The brain works and the pet lives in a small 3D garden in the browser (placeholder art). Next: a server so it lives 24/7 and remembers.

## How it works

- **The brain decides.** Every tick, each possible action gets a utility score from the pet's needs, personality, memories and boredom. The best one wins.
- **The AI advises, never decides.** If enabled, an AI model can nudge the brain and writes a Daily Digest of the pet's day from facts the code gathers. If the AI is offline or out of credits, the pet keeps living.
- **The brain is pure.** No clock, no randomness and no I/O inside it: time and a seeded random number generator are passed in. The same seed and inputs always give the same pet, which makes it easy to test and replay.

## Tech

TypeScript (strict) · Node.js · pnpm workspaces · Vite · Three.js (WebGPU, with WebGL 2 fallback) · Vitest · ESLint + Prettier · GitHub Actions. Coming next: Hono, Zod, SQLite + Drizzle, Server-Sent Events, Vercel AI SDK, Docker.

## Repo layout

| Path              | What                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| `packages/brain`  | The pet's mind. Pure TypeScript, zero dependencies, no I/O.          |
| `apps/web`        | The 3D garden (Vite + Three.js) and the HTML HUD.                    |
| `docs/decisions/` | Short architecture decision records (ADRs): why things are this way. |

## Development

Requires Node.js 26+ and pnpm.

```bash
pnpm install       # install dependencies
pnpm dev           # the garden at http://localhost:5173 (try ?name=Pebble&seed=42)
pnpm brain:sim     # simulate a day in the terminal (--hours, --seed, --personality lazy=1)
pnpm test          # run all tests
pnpm lint          # ESLint
pnpm format:check  # Prettier (pnpm format to fix)
pnpm typecheck     # TypeScript
```

## License

[MIT](LICENSE)
