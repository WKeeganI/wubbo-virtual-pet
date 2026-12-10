# Wubbo

[![CI](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml)

An autonomous virtual pet that lives on a website, 24/7. A wubbo has needs (hunger, energy, fun, social, hygiene), a personality, gets bored of doing the same thing, and remembers what happened to it. It decides what to do on its own. An optional AI model can advise its brain and help it learn new things, like painting or building a house, but the pet always makes its own choices and runs fine without AI. Once a day you can catch up on everything it got up to in its **Daily Digest**.

> **Status:** early development. The pet lives 24/7 on a small server that saves it to SQLite, and you watch it live in 3D in the browser (placeholder art), on its own planet (100 m from its centre to the ground, about 628 m round) that you can walk all the way round: a small town where it was born, a lake with a beach, forest, a desert on the far side and snow at the poles. It has a personality, gets bored, remembers its days, grows a favourite thing, has no home and roams the planet, eating wild berries, washing in springs and chatting with the birds in whatever biome it's in (or spawning its own bowl, ball and tub wherever it is), hides in the long grass, looks round any building in town, fishes at the lake and rows its little boat round it, camps out wherever it is when it gets dark (a sleeping bag and a campfire; it has its own day and night), and gets a plain Daily Digest each night. It has weather too: a sun and moon that cross the sky, clouds that gather and drift, rain over the town, forest and lake, snow in the snow and a dry desert, and the weather changes what it does: in the rain it shelters under a bird tree or in a cottage (and sleeps indoors on a wet night), splashes in puddles if it's playful, and plays in the snow when it's snowing. When it's indoors, a marker floats over the roof; walk in through the door to find it having a look round. Feed it, pat it or throw it its ball and it reacts. Every visit starts out in space, looking down at the whole little planet with a pin over the pet; press Visit and you swoop down into first person, a few steps from it, a little map in the corner shows the ground around you and points the way to it, Find (or F) takes you back to it, and Fly (or G) lets you fly about. WASD and the arrow keys (or the mouse) on a computer; on a phone, slide on the left to walk, drag on the right to look, and tap to jump. Next: the optional AI advisor.

## How it works

- **The brain decides.** Every tick, each possible action gets a utility score from the pet's needs, personality, what it has learned to enjoy, and how bored it is of it. The best one wins, and the pet can always say why ("hunger was 31; bored of sitting").
- **It remembers.** Moments that felt like something (a game when bored, a pat, going hungry) go into short-term memory. When it sleeps it keeps the few that stood out and nudges how much it likes each thing it did, so over a week it grows a favourite. A playful wubbo comes to love the ball; a sociable one, the birds.
- **The AI advises and teaches, never decides.** If enabled, an AI model looks at what's going on in the brain and suggests small nudges ("in the mood to explore"), and from time to time proposes something new to learn or make, like a painting skill or a house to build. Every suggestion is checked against the rules and the world's building blocks, and the brain still makes every choice: a hungry pet eats, whatever the AI says. If the AI is offline or out of credits, the pet keeps living and keeps everything it has learned.
- **A Daily Digest of its day.** Once a day each pet gets its own digest ("Wubbo's Daily Digest"): what it ate, how it slept, what it played, what it learned or built. Code gathers the facts, so there's always a plain version; with AI on, the facts are written up as a friendly short read. The digest only reports, it never changes what the pet does.
- **The brain is pure.** No clock, no randomness and no I/O inside it: time and a seeded random number generator are passed in. The same seed and inputs always give the same pet, which makes it easy to test and replay.
- **The server keeps it alive.** It ticks the brain once a second, saves the pet (including where its random number generator is up to, so a restart carries on exactly where it stopped), catches up on time it was switched off, and streams every change to the browser with Server-Sent Events.

## Tech

TypeScript (strict) · Node.js · pnpm workspaces · Hono · Zod · SQLite (`node:sqlite`) + Drizzle ORM · Server-Sent Events · Vite · Three.js (WebGPU, with WebGL 2 fallback) · Vitest · ESLint + Prettier · GitHub Actions · Docker (multi-arch, runs on a Raspberry Pi 3). Coming next: Vercel AI SDK.

## Repo layout

| Path              | What                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| `packages/brain`  | The pet's mind. Pure TypeScript, zero dependencies, no I/O.          |
| `packages/shared` | The API contract: Zod schemas shared by the server and the web app.  |
| `apps/server`     | Hono server: tick loop, SQLite persistence, REST + SSE API.          |
| `apps/web`        | The 3D planet (Vite + Three.js) and the HTML HUD.                    |
| `docker/`         | The Dockerfile and the compose file that runs Wubbo on the Pi.       |
| `docs/decisions/` | Short architecture decision records (ADRs): why things are this way. |

## Development

Requires Node.js 26+ and pnpm.

```bash
pnpm install       # install dependencies
pnpm dev           # server + garden at http://localhost:5173 (hot reload)
pnpm build         # build the web app; then `pnpm start` serves it all at http://localhost:3000
pnpm brain:sim     # simulate a day in the terminal (--hours, --seed, --personality lazy=1)
pnpm test          # run all tests
# add ?stats to the garden's address to see frames per second, draw calls and triangles
pnpm lint          # ESLint
pnpm format:check  # Prettier (pnpm format to fix)
pnpm typecheck     # TypeScript
```

The pet is saved in `data/wubbo.db`. To give it a personality, copy `wubbo.config.example.yaml` to `wubbo.config.yaml` and edit it. Add `?local` to the garden's address to run a throwaway pet in the browser instead, with a speed control (`?local&seed=42&hour=21` picks the random seed and starts at 9pm, handy for seeing night; add `&day=12` to start later on, after the first fair day, when the weather has come in, and `&biome=snow` to start in a biome).

### Running it on a Raspberry Pi

Wubbo runs 24/7 on a Raspberry Pi 3 Model B (1 GB) with 64-bit Raspberry Pi OS Lite, live at **[wubbo.dev](https://wubbo.dev)** through a Cloudflare Tunnel (no ports open at home; the setup is at the top of `docker/compose.yaml`). After CI passes on main, GitHub Actions builds the Docker image for arm64 and amd64 and publishes it as `ghcr.io/wkeegani/wubbo-virtual-pet`, so the Pi never builds anything. On the Pi:

```bash
sudo apt install docker.io docker-compose   # Docker from Debian's own packages
sudo usermod -aG docker $USER               # use Docker without sudo (log in again after)
mkdir -p ~/wubbo/data && cd ~/wubbo          # put docker/compose.yaml here
docker compose up -d                        # then open http://<the Pi's name>.local:3000
```

The pet lives in `~/wubbo/data` (`wubbo.db`, plus `wubbo.config.yaml` if you add one). It updates itself: a systemd timer (`docker/wubbo-update.timer`) checks for a new image every 15 minutes and restarts Wubbo on it, so every push that passes CI is live on the Pi within about half an hour. To update by hand, run `docker compose pull && docker compose up -d`. See [ADR 16](docs/decisions/0016-docker-on-the-pi.md).

### API

| Route                       | What                                                                  |
| --------------------------- | --------------------------------------------------------------------- |
| `GET /api/v1/now`           | The pet, the world, the pet's clock and recent log lines              |
| `GET /api/v1/feed?limit=20` | Recent log lines                                                      |
| `GET /api/v1/memories`      | Favourite thing, likes and long-term memories                         |
| `GET /api/v1/digests`       | Recent Daily Digests (`?limit=7`)                                     |
| `GET /api/v1/stream`        | Live updates (Server-Sent Events): a snapshot, then ticks and changes |
| `POST /api/v1/interactions` | `{ "kind": "feed" \| "pet" \| "throwBall" }`, rate-limited            |
| `GET /api/v1/health`        | `{ "ok": true }`                                                      |

## How it was built

Built with help from Claude Code as a pair programmer. The architecture, decisions and tuning are mine; the reasoning behind them is in [`docs/decisions/`](docs/decisions/).

## License

[MIT](LICENSE)
