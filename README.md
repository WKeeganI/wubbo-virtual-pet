# Wubbo

[![CI](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/WKeeganI/wubbo-virtual-pet/actions/workflows/ci.yml)

[![Wubbo chasing a ball, fishing from the bank and rowing across the lake](docs/images/wubbo.gif)](https://wubbo.dev)

**[Visit Wubbo live](https://wubbo.dev)** · [How it works](#how-it-works) · [Run locally](#development)

Wubbo lives on a tiny planet, even when nobody’s watching. You might find him building a sandcastle, sheltering from the rain or waiting for the train. He chooses what to do next, remembers the highlights and writes his **Daily Digest** when he goes to sleep.

One Raspberry Pi runs his world around the clock. Everyone who visits sees the same Wubbo.

## How Wubbo grows

A swim gives his coat a little more shine. A dozen boat trips can earn him fin ears. Keep coming back to the lake and those small changes could add up to a whole new form.

![Six previews of the same mint-green blob growing into Tide, Bloom, Sun, Frost, Cloud and Comet](docs/images/evolution.gif)

_Evolution preview, from left to right — Tide, Bloom, Sun, Frost, Cloud and Comet._ These are possible futures for one pet. His habits decide which one he grows into. The Daily Digest explains what changed and why.

**When forms collide**, Wubbo keeps his first form and can grow into one of 15 hybrids. A Bloom who takes to the lake can become Waterlily, with leafy fins and a pink lily crown. A Frost who loves travelling can become Aurora, with crystal wings and a star tail.

After his first evolution, Wubbo remembers the strongest habit from each of his last ten active days. If a different habit leads on six of them, the two forms combine. Days without a strong habit don't count. When the mix fades, his original form shows again. Try **Mix with** in the local evolution preview to see each pairing.

## Visiting the planet

Press **Visit Wubbo** to swoop down from space. Walk around the town, follow the shoreline of either lake or cross the forest to the desert. The two poles are snowy. A little map points towards Wubbo, and a marker over a roof means he’s inside.

- **On a computer**, use WASD to walk, the mouse or arrow keys to look around and Space to jump. Press F to find Wubbo or G to fly.
- **On a phone**, slide on the left to walk, drag on the right to look and tap to jump.
- **At a station**, board when the train stops. Wubbo sometimes catches it to a biome he misses. He rides in the first carriage and you ride in the second.

Watch for little thought bubbles. An apple means he’s hungry, a crescent moon means he’s tired and a question mark means he’s curious. Sparkles go with happy moments, and an exclamation mark pops up when he discovers something new.

Each visit starts quiet. Turn on **Sound** and walk up to Wubbo to hear his footsteps, splashes, munching, sleepy snores and happy chirps. The sounds fade as you walk away. Press **Sound** again to mute them.

You can feed him, give him a pat or use the sentence builder to talk to him. A pat can wake him from a nap. Once he’s tucked in for the night, let him sleep.

## The wish board

Open **Say something → Wish board**. **Most wanted** shows the ten most requested ideas and what Wubbo thinks of them. **Wish too** fills in the sentence for you. You can change it before pressing **Send**. Each visitor counts once per wish per day. Only word IDs from the list leave your browser.

Choose **Looks** to suggest a feature like butterfly wings or whiskers, or support someone else's idea. Wubbo gives his opinion and the votes help me pick what to build next. Once an update adds the feature, **Granted** follows its progress. Wubbo still earns it through his habits. He can wear two small features at a time and keeps his main form as new features grow in.

Place matters. The castle in the forest leaves a wish for a castle in the desert open. When an update adds what visitors asked for, the wish moves to **Granted** and the news appears in the mailbag. Wubbo decides when to try it. The board shows his experience with that activity across all locations, and his Daily Digest tells the story of discoveries and firsts.

## How it works

- **The brain decides.** Every tick, each possible action gets a utility score from the pet's needs, personality, what it has learned to enjoy, how bored it is of it, and how much it longs to see somewhere new. The best one wins, and every decision keeps its score breakdown, so the simulator can show why ("hunger was 31; bored of sitting").
- **It remembers.** Moments that felt like something (a game when bored, a pat, going hungry) go into short-term memory. When it sleeps it keeps the few that stood out and nudges how much it likes each thing it did, so over a week it grows a favourite. A playful wubbo comes to love the ball; a sociable one, the birds.
- **Visitors shape it, code decides.** Visitors build sentences from a list of a few hundred searchable words ("Wubbo, you should build a snowman", "There should be a castle in the deep forest", "You'd look great with butterfly wings", "Wubbo doesn't like the rain", "You're fluffy!", "What's your favourite food?"). Only word ids are ever sent, never typed text, so nothing personal is collected. The pet forms its own opinion from its personality and what it has come to like and replies in character; the most-wanted things get built in updates. Wishes are kept as one row each with a count (a visitor counts once a day), with daily limits per visitor, so the database stays small however much people ask.
- **A Daily Digest of its day.** Once a day each pet gets its own digest ("Wubbo's Daily Digest"), written by code from the day's facts: what it ate, how it slept, where it went, what it played. The digest only reports, it never changes what the pet does.
- **The brain is pure.** No clock, no randomness and no I/O inside it: time and a seeded random number generator are passed in. The same seed and inputs always give the same pet, which makes it easy to test and replay.
- **The server keeps it alive.** It ticks the brain once a second, saves the pet (including where its random number generator is up to, so a restart carries on exactly where it stopped), catches up on time it was switched off, and streams every change to the browser with Server-Sent Events.

## Tech

TypeScript (strict) · Node.js · pnpm workspaces · Hono · Zod · SQLite (`node:sqlite`) + Drizzle ORM · Server-Sent Events · Vite · Three.js (WebGPU, with WebGL 2 fallback) · Vitest · ESLint + Prettier · GitHub Actions · Docker (multi-arch, runs on a Raspberry Pi 3).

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
pnpm wishes        # what visitors wish for most, and what the pet thinks of each
pnpm test          # run all tests
# add ?stats to the garden's address to see frames per second, draw calls and triangles
pnpm lint          # ESLint
pnpm format:check  # Prettier (pnpm format to fix)
pnpm typecheck     # TypeScript
```

To compare all six forms, open the [local evolution preview](http://localhost:5173/?local&looks) with the dev server running. Drag to turn Wubbo and use the slider to step through an example routine. Choose **Walk** or **Row** to see him move, pick an expression to watch him react, or pause to inspect a pose. Switch **Light** from Studio to Noon, Dusk or Night to see the same coat under the garden's clear skies. The preview uses a throwaway pet and starts paused if you prefer reduced motion. Run `pnpm brain:sim --days 60 --seed 42 --quiet` to see how a simulated life actually turns out.

The pet is saved in `data/wubbo.db`. To give it a personality, copy `wubbo.config.example.yaml` to `wubbo.config.yaml` and edit it. Add `?local` to the garden's address to run a throwaway pet in the browser instead, with a speed control (`?local&seed=42&hour=21` picks the random seed and starts at 9pm, handy for seeing night; add `&day=12` to start later on, after the first fair day, when the weather has come in, `&biome=snow` to start in a biome, and `&personality=playful=0.5,lazy=-0.2` to give it a personality).

### Running it on a Raspberry Pi

Wubbo runs 24/7 on a Raspberry Pi 3 Model B (1 GB) with 64-bit Raspberry Pi OS Lite, live at **[wubbo.dev](https://wubbo.dev)** through a Cloudflare Tunnel (no ports open at home; the setup is at the top of `docker/compose.yaml`). After CI passes on main, GitHub Actions builds the Docker image for arm64 and amd64 and publishes it as `ghcr.io/wkeegani/wubbo-virtual-pet`, so the Pi never builds anything. On the Pi:

```bash
sudo apt install docker.io docker-compose   # Docker from Debian's own packages
sudo usermod -aG docker $USER               # use Docker without sudo (log in again after)
mkdir -p ~/wubbo/data && cd ~/wubbo          # put docker/compose.yaml here
docker compose up -d                        # see the top of compose.yaml to go public
```

The pet lives in `~/wubbo/data` (`wubbo.db`, plus `wubbo.config.yaml` if you add one). It updates itself: a systemd timer (`docker/wubbo-update.timer`) checks for a new image every 15 minutes and restarts Wubbo on it, so every push that passes CI is live on the Pi within about half an hour. To update by hand, run `docker compose pull && docker compose up -d`. See [ADR 16](docs/decisions/0016-docker-on-the-pi.md).

### API

| Route                       | What                                                                  |
| --------------------------- | --------------------------------------------------------------------- |
| `GET /api/v1/now`           | The pet, the world, the pet's clock and recent log lines              |
| `GET /api/v1/feed?limit=20` | Recent log lines                                                      |
| `GET /api/v1/memories`      | Favourite thing, likes and long-term memories                         |
| `GET /api/v1/digests`       | Recent Daily Digests (`?limit=7`)                                     |
| `GET /api/v1/wishes`        | Top ten ideas, all open appearance wishes and the history of grants   |
| `GET /api/v1/mailbag`       | Recent sentences, replies and granted wishes                          |
| `POST /api/v1/say`          | Sentence shape and word IDs from the builder, rate-limited            |
| `GET /api/v1/stream`        | Live updates (Server-Sent Events): a snapshot, then ticks and changes |
| `POST /api/v1/interactions` | `{ "kind": "feed" \| "pet" \| "throwBall" }`, rate-limited            |
| `GET /api/v1/health`        | `{ "ok": true }`                                                      |

## How it was built

The [architecture decision records](docs/decisions/) explain why I chose this design and how it evolved.

## License

[MIT](LICENSE)
