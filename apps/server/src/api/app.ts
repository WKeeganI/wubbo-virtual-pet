import { serveStatic } from "@hono/node-server/serve-static";
import { getConnInfo } from "@hono/node-server/conninfo";
import { DEFAULT_TUNING, favourite } from "@wubbo/brain";
import {
  API_PREFIX,
  interactionRequestSchema,
  type DigestsResponse,
  type ErrorResponse,
  type FeedResponse,
  type MemoriesResponse,
  type StreamMessage,
} from "@wubbo/shared";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PetLoop } from "../pets/pet-loop.ts";
import { createRateLimiter } from "./rate-limit.ts";

export interface AppOptions {
  readonly loop: PetLoop;
  /** The built web app (apps/web/dist) to serve, or null to serve only the API. */
  readonly webRoot: string | null;
  readonly now: () => number;
  /** Who's asking, for rate limiting. Defaults to the visitor's IP address. */
  readonly clientKey?: (c: Context) => string;
  /** Whether visitors come through Cloudflare, so their address is in its header. */
  readonly behindCloudflare?: boolean;
  /** Interactions allowed per visitor per minute. */
  readonly interactionsPerMinute?: number;
}

const FEED_DEFAULT = 20;
const FEED_MAX = 50;
const DIGESTS_DEFAULT = 7;
const DIGESTS_MAX = 30;

/** A `?limit=` query value, clamped to 1…max, or the default if it isn't a whole number. */
function limitFrom(query: string | undefined, fallback: number, max: number): number {
  const requested = Number(query ?? fallback);
  return Number.isInteger(requested) ? Math.min(max, Math.max(1, requested)) : fallback;
}

/**
 * Vite puts a hash of each file's contents in its name (index-BWGiHqV7.js), so those can be
 * cached forever: a new build has new names. index.html keeps its name, so browsers must
 * check for a new one every time, or they'd keep loading an old build after a deploy.
 */
function cacheControlFor(path: string): string {
  return path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
}

/** The connection's IP address. */
function connectionAddress(c: Context): string {
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    // Requests made in tests have no real connection behind them.
    return "unknown";
  }
}

/**
 * The visitor's IP address as Cloudflare saw it. Through the tunnel every request comes from
 * the tunnel itself, so the connection's address is the same for everyone; Cloudflare puts
 * the real one in `CF-Connecting-IP`. Only trusted when told it's behind Cloudflare.
 */
function cloudflareAddress(c: Context): string {
  const address = c.req.header("CF-Connecting-IP")?.trim() ?? "";
  return address === "" ? connectionAddress(c) : address;
}

/**
 * The HTTP API (≈ an ASP.NET minimal API: routes mapped to handlers). Built by a function
 * rather than at import time, so tests can create one around a pet of their own and call it
 * with `app.request(...)`, no network needed.
 */
export function createApp(options: AppOptions): Hono {
  const { loop } = options;
  const clientKey =
    options.clientKey ??
    (options.behindCloudflare === true ? cloudflareAddress : connectionAddress);
  const limiter = createRateLimiter({
    limit: options.interactionsPerMinute ?? 20,
    windowMs: 60_000,
    now: options.now,
  });

  const app = new Hono();
  const api = new Hono();

  api.get("/health", (c) => c.json({ ok: true }));

  api.get("/now", (c) => c.json(loop.snapshot()));

  api.get("/feed", (c) => {
    const limit = limitFrom(c.req.query("limit"), FEED_DEFAULT, FEED_MAX);
    return c.json({ lines: loop.feed(limit) } satisfies FeedResponse);
  });

  api.get("/memories", (c) => {
    const { memory } = loop.snapshot().pet;
    return c.json({
      favourite: favourite(memory, DEFAULT_TUNING),
      likes: [...memory.likes],
      longTerm: [...memory.longTerm].reverse(),
    } satisfies MemoriesResponse);
  });

  api.get("/digests", (c) => {
    const limit = limitFrom(c.req.query("limit"), DIGESTS_DEFAULT, DIGESTS_MAX);
    return c.json({ digests: loop.digests(limit) } satisfies DigestsResponse);
  });

  api.get("/stream", (c) =>
    streamSSE(c, async (stream) => {
      // Messages are queued and written one at a time: writes are async, and two at once
      // could interleave on the wire.
      let writing = Promise.resolve();
      const send = (message: StreamMessage) => {
        writing = writing
          .then(() => stream.writeSSE({ event: message.event, data: JSON.stringify(message.data) }))
          .catch(() => undefined);
      };

      send({ event: "snapshot", data: loop.snapshot() });
      const unsubscribe = loop.subscribe(send);
      stream.onAbort(unsubscribe);

      // Hold the connection open until the page goes away. A tick goes out every second,
      // so the stream is never idle long enough for a proxy to close it.
      while (!stream.aborted) await stream.sleep(30_000);
      unsubscribe();
    }),
  );

  api.post("/interactions", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const request = interactionRequestSchema.safeParse(body);
    if (!request.success) {
      return c.json({ error: 'Send JSON like { "kind": "feed" }' } satisfies ErrorResponse, 400);
    }
    const waitSeconds = limiter.take(clientKey(c));
    if (waitSeconds > 0) {
      c.header("Retry-After", waitSeconds.toString());
      return c.json(
        { error: "That's a lot of attention! Try again in a moment." } satisfies ErrorResponse,
        429,
      );
    }
    const result = loop.interact(request.data.kind);
    if (!result.ok) return c.json({ error: result.error } satisfies ErrorResponse, 409);
    return c.json({ ok: true });
  });

  // Last, so it only catches what no route above matched (and before the web app's
  // catch-all, so a mistyped API path gets JSON rather than index.html).
  api.all("*", (c) => c.json({ error: "No such API route" } satisfies ErrorResponse, 404));

  app.route(API_PREFIX, api);

  if (options.webRoot) {
    const webRoot = options.webRoot;
    const indexHtml = readFileSync(join(webRoot, "index.html"), "utf8");
    // Runs around everything below: once the response is ready, say how to cache it.
    app.use("/*", async (c, next) => {
      await next();
      c.res.headers.set("Cache-Control", cacheControlFor(c.req.path));
    });
    app.use("/*", serveStatic({ root: webRoot }));
    // Any other page path gets the app itself, which reads its settings from the URL.
    app.get("*", (c) => c.html(indexHtml));
  }

  return app;
}
