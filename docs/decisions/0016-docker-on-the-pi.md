# 16. Docker on the Pi, with images built by CI

- **Status:** accepted
- **Date:** 2026-12-09

## Context

Wubbo needs to run 24/7 on a Raspberry Pi 3 Model B: 1 GB of memory, a microSD card and Wi-Fi, running Raspberry Pi OS Lite (64-bit). Later it may move to a small cloud server. We wanted one way to run it on both, with nothing built on the Pi itself, which is slow and has little memory to spare.

## Decision

**One Docker image** (`docker/Dockerfile`) holds the server and the built 3D website. It's a multi-stage build:

- **Build:** one stage installs everything and builds the site.
- **Runtime packages:** another installs only what the server needs to run (`pnpm install --prod --filter "@wubbo/server..."`, about 23 MB).
- **The image that runs:** the last stage copies those, the server's TypeScript and the built site into `node:26-slim`. Node runs the TypeScript directly, so there's no compile step. It runs as the unprivileged `node` user, with a health check against `/api/v1/health`.

**Fast multi-arch builds.** Nothing Wubbo runs has native add-ons (it uses `node:sqlite`), so the first two stages run on the build machine's own chip (`--platform=$BUILDPLATFORM`). Only the last stage is per target: arm64 for the Pi, amd64 for a cloud server. That stage only copies files, so emulation costs almost nothing.

**GitHub Actions builds and publishes it** (`.github/workflows/image.yml`):

- **When:** after CI passes on main, so a commit that fails its checks never becomes an image.
- **Where:** a public image on GHCR, `ghcr.io/wkeegani/wubbo-virtual-pet`. Public, so the Pi can pull it with no token stored on it. It holds only what the public repo already does; config and secrets stay on the host.
- **Tags:** `latest`, plus the short commit hash, for rolling back.

**`docker/compose.yaml` runs it on the host:**

- **Keeps running:** restarts after crashes and reboots (`unless-stopped`).
- **The pet's home:** a bind-mounted `./data` holds `wubbo.db` and the optional `wubbo.config.yaml`, so updates never touch the pet.
- **Time to save:** a 20 s stop grace period, so Wubbo saves before it goes.
- **Limits:** a 384 MB memory cap, and small rotated logs for the SD card.
- **Time zone:** `TZ` is set, because a pet's clock starts at the local time of day when it's born.

**On the Pi,** Docker comes from Debian's own packages (`docker.io`, `docker-compose`), so there's no extra package source to trust.

## Consequences

- **Updating is automatic:** a systemd timer on the Pi (`docker/wubbo-update.timer` and `.service`) pulls the image every 15 minutes, restarts Wubbo only if it changed, and clears old images off the card. So a push that passes CI is live within about half an hour. It's the Pi pulling a public image, so GitHub never needs a way into the home network. The catch: anything on main goes live once CI passes. To roll back, pin `image:` in `compose.yaml` to an earlier commit's tag.
- **Memory:** Docker's engine takes some of the Pi's memory. Wubbo itself uses about 120 MB, so there's room to spare.
- **Public through a Cloudflare Tunnel** (added the same day): `cloudflared` runs next to Wubbo, as a compose service switched on by a `.env`, and carries `wubbo.dev` to him. No ports are open on the home router, and the home IP stays hidden. It was first made from the command line (`cloudflared tunnel login/create/route dns`, settings in a file on the Pi). It was then replaced the next day by a tunnel managed in Cloudflare's dashboard (Networking → Tunnels), whose one route sends `wubbo.dev` to `http://wubbo:3000`. The Pi only holds its token, in `.env`, readable only by its owner. The server tells visitors apart by Cloudflare's `CF-Connecting-IP` header (`server.behindCloudflare`), so each keeps their own limits. Still to do: nightly backups of `wubbo.db` and a new SD card.
- **Not being overrun** (added with going public): Cloudflare caches the hashed script and stylesheet files, so the Pi sends them about once. Feed, pat and throw requests over 1 KB are refused before they're read. Live streams are capped at 200 in all and 10 per visitor (a household shares an address). For these limits, an IPv6 visitor is counted by their /64 block, not their full address. Homes and phones get a whole block, and devices switch between addresses in it for privacy, so counting full addresses let anyone dodge the limits. A live test from a Mac found exactly this: 12 views from two addresses, 9 and 3, so neither reached the cap. Each update is turned into JSON once and shared by every stream, rather than once per viewer every second. Every response carries security headers: a Content Security Policy (scripts and everything else from Wubbo's own site only; never shown inside another site) and the usual `nosniff` and frame headers, from Hono's `secureHeaders`.
- **Locked-down containers and fresh images:** both containers run with a read-only filesystem (only Wubbo's data folder and an in-memory `/tmp` can be written), with all Linux capabilities dropped and `no-new-privileges`. The image is rebuilt every Monday with `pull: true`, but only if CI passed on main's latest commit, so the base image's security fixes arrive without waiting for a push. Dependabot alerts and automatic security fixes are on (`.github/dependabot.yml`: npm security fixes only, plus a monthly grouped check of the GitHub Actions). Secret scanning with push protection was already on. Since a push to main now deploys, the GitHub account's two-factor authentication guards the Pi too.
- **The card:** the current SD card is from 2016. Swap it before going public, and keep the backups off the card.
