# Wubbo

[![CI](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml)

An autonomous virtual pet that lives on a website, 24/7. A wubbo has needs (hunger, energy, fun, social, hygiene), a personality, gets bored of doing the same thing, and remembers what happened to it. It decides what to do on its own. An optional AI model can advise its brain and help it learn new things, like painting or building a house, but the pet always makes its own choices and runs fine without AI. Once a day you can catch up on everything it got up to in its **Daily Digest**.

> **Status:** early development. The brain works and the pet lives in a small 3D garden in the browser (placeholder art). Next: a server so it lives 24/7 and remembers.

## How it works

- **The brain decides.** Every tick, each possible action gets a utility score from the pet's needs, personality, memories and boredom. The best one wins.
- **The AI advises and teaches, never decides.** If enabled, an AI model looks at what's going on in the brain and suggests small nudges ("in the mood to explore"), and from time to time proposes something new to learn or make, like a painting skill or a house to build. Every suggestion is checked against the rules and the world's building blocks, and the brain still makes every choice: a hungry pet eats, whatever the AI says. If the AI is offline or out of credits, the pet keeps living and keeps everything it has learned.
- **A Daily Digest of its day.** Once a day each pet gets its own digest ("Wubbo's Daily Digest"): what it ate, how it slept, what it played, what it learned or built. Code gathers the facts, so there's always a plain version; with AI on, the facts are written up as a friendly short read. The digest only reports, it never changes what the pet does.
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

## How it was built

Built with help from Claude Code as a pair programmer. The architecture, decisions and tuning are mine; the reasoning behind them is in [`docs/decisions/`](docs/decisions/).

## License

[MIT](LICENSE)
