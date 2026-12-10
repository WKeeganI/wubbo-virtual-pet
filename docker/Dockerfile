# Wubbo in one image: the server (brain tick loop, API, SQLite) and the built 3D website.
# Build from the repo root: docker build -f docker/Dockerfile .
#
# A multi-stage build (roughly: separate build and publish steps, like `dotnet publish` in
# one container and only its output copied into a small runtime image). Everything Wubbo
# runs is plain JavaScript/TypeScript with no native add-ons, so the build stages run on the
# build machine's own chip (`$BUILDPLATFORM`) and only the last stage is per target (arm64
# for the Pi, amd64 for a cloud server). That keeps a multi-arch build fast: nothing runs
# under emulation except a mkdir.

ARG NODE_VERSION=26

# --- 1. Install everything and build the website -----------------------------------------
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-slim AS build
WORKDIR /app
# Node no longer ships corepack, so install the exact pnpm the repo asks for.
RUN npm install --global pnpm@12.25.1
# Package manifests first: Docker reuses the install layer until a manifest or the lockfile
# changes, so a code-only change skips the slow install.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/brain/package.json packages/brain/
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @wubbo/web build

# --- 2. Just the server's runtime dependencies -------------------------------------------
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-slim AS prod-deps
WORKDIR /app
RUN npm install --global pnpm@12.25.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/brain/package.json packages/brain/
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
# `@wubbo/server...` = the server and the workspace packages it uses; --prod skips dev tools.
RUN pnpm install --frozen-lockfile --prod --filter "@wubbo/server..."

# --- 3. The image that runs ---------------------------------------------------------------
FROM node:${NODE_VERSION}-slim
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    WUBBO_CONFIG=/app/data/wubbo.config.yaml \
    WUBBO_DB=/app/data/wubbo.db
COPY --from=prod-deps /app ./
# Node runs the TypeScript directly (type stripping), so the source is the program.
COPY packages/brain/src packages/brain/src
COPY packages/shared/src packages/shared/src
COPY apps/server/src apps/server/src
COPY apps/server/drizzle apps/server/drizzle
COPY --from=build /app/apps/web/dist apps/web/dist
# The pet lives in /app/data (a folder on the host, mounted over this). Run as the
# unprivileged `node` user (uid 1000), not root.
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
# A small Node one-liner instead of curl, which the slim image doesn't have.
HEALTHCHECK --interval=2m --timeout=10s --start-period=1m --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/v1/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/src/main.ts"]
