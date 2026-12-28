import { serveStatic } from "@hono/node-server/serve-static";
import { getConnInfo } from "@hono/node-server/conninfo";
import { DEFAULT_TUNING, favourite } from "@wubbo/brain";
import {
  API_PREFIX,
  interactionRequestSchema,
  sayRequestSchema,
  type DigestsResponse,
  type ErrorResponse,
  type FeedResponse,
  type MailbagResponse,
  type MemoriesResponse,
  type SayResponse,
  type StreamMessage,
} from "@wubbo/shared";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PetLoop } from "../pets/pet-loop.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createSayGate, type SayGateOptions } from "./say-gate.ts";
import { visitorKey } from "./visitor.ts";

export interface AppOptions {
  readonly loop: PetLoop;
  /** The built web app (apps/web/dist) to serve, or null to serve only the API. */
  readonly webRoot: string | null;
  readonly now: () => number;
  /** Who's asking, for rate limiting. Defaults to the visitor's IP address (IPv6: its /64). */
  readonly clientKey?: (c: Context) => string;
  /** Whether visitors come through Cloudflare, so their address is in its header. */
  readonly behindCloudflare?: boolean;
  /** Interactions allowed per visitor per minute. */
  readonly interactionsPerMinute?: number;
  /** The most live streams open at once, from everyone. */
  readonly maxStreams?: number;
  /** The sentence builder's daily limits (see say-gate.ts). */
  readonly say?: SayGateOptions;
  /** The most live streams open at once from one visitor (a household shares an address). */
  readonly maxStreamsPerVisitor?: number;
}

const FEED_DEFAULT = 20;
const FEED_MAX = 50;
const MAILBAG_DEFAULT = 8;
const MAILBAG_MAX = 30;
const DIGESTS_DEFAULT = 7;
const DIGESTS_MAX = 30;
/**
 * Live streams: each open page holds one, and a Pi 3 has only so much to go round. Enough
 * for a busy day; a script opening thousands is turned away.
 */
const STREAMS_MAX = 200;
const STREAMS_PER_VISITOR = 10;
/** A feed, pat or throw is a few bytes: anything bigger is turned away before it's read. */
const INTERACTION_MAX_BYTES = 1024;

/**
 * What browsers may do with Wubbo's pages: run scripts and load anything only from Wubbo's
 * own site (plus images the 3D code makes itself), and never be shown inside another site
 * (a common trick to get people clicking things they can't see).
 */
const CONTENT_SECURITY_POLICY = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'", "data:", "blob:"],
  connectSrc: ["'self'"],
  workerSrc: ["'self'", "blob:"],
  objectSrc: ["'none'"],
  baseUri: ["'none'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
};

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
  const address = options.behindCloudflare === true ? cloudflareAddress : connectionAddress;
  // IPv6 visitors are counted by their /64 block (see visitor.ts).
  const clientKey = options.clientKey ?? ((c: Context) => visitorKey(address(c)));
  const limiter = createRateLimiter({
    limit: options.interactionsPerMinute ?? 20,
    windowMs: 60_000,
    now: options.now,
  });

  const maxStreams = options.maxStreams ?? STREAMS_MAX;
  const maxStreamsPerVisitor = options.maxStreamsPerVisitor ?? STREAMS_PER_VISITOR;
  let streamsOpen = 0;
  /** Streams open per visitor (`Map` ≈ Dictionary<TKey, TValue>). */
  const streamsByVisitor = new Map<string, number>();
  /**
   * Every open stream gets the same update object, so each is turned into JSON once and
   * shared, instead of once per viewer every second. (A WeakMap lets an update be
   * garbage-collected once it's sent: ≈ ConditionalWeakTable.)
   */
  const json = new WeakMap<StreamMessage, string>();
  const toJson = (message: StreamMessage): string => {
    let text = json.get(message);
    if (text === undefined) {
      text = JSON.stringify(message.data);
      json.set(message, text);
    }
    return text;
  };

  const app = new Hono();
  const api = new Hono();

  // Safety headers on every response, pages and API alike.
  app.use("*", secureHeaders({ contentSecurityPolicy: CONTENT_SECURITY_POLICY }));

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

  api.get("/wishes", (c) => c.json(loop.wishBoard()));

  api.get("/mailbag", (c) => {
    const limit = limitFrom(c.req.query("limit"), MAILBAG_DEFAULT, MAILBAG_MAX);
    return c.json({ letters: loop.mailbag(limit) } satisfies MailbagResponse);
  });

  api.get("/digests", (c) => {
    const limit = limitFrom(c.req.query("limit"), DIGESTS_DEFAULT, DIGESTS_MAX);
    return c.json({ digests: loop.digests(limit) } satisfies DigestsResponse);
  });

  api.get("/stream", (c) => {
    const visitor = clientKey(c);
    const theirs = streamsByVisitor.get(visitor) ?? 0;
    if (theirs >= maxStreamsPerVisitor) {
      return c.json(
        {
          error: "Too many live views open from here. Close a few tabs and try again.",
        } satisfies ErrorResponse,
        429,
      );
    }
    if (streamsOpen >= maxStreams) {
      c.header("Retry-After", "30");
      return c.json(
        {
          error: "Wubbo has a lot of visitors right now. Try again in a minute.",
        } satisfies ErrorResponse,
        503,
      );
    }
    streamsOpen++;
    streamsByVisitor.set(visitor, theirs + 1);
    let released = false;
    /** Gives the stream's place back, once, however it ends. */
    const release = () => {
      if (released) return;
      released = true;
      streamsOpen--;
      const left = (streamsByVisitor.get(visitor) ?? 1) - 1;
      if (left > 0) streamsByVisitor.set(visitor, left);
      else streamsByVisitor.delete(visitor);
    };

    return streamSSE(c, async (stream) => {
      // Messages are queued and written one at a time: writes are async, and two at once
      // could interleave on the wire.
      let writing = Promise.resolve();
      const send = (message: StreamMessage) => {
        writing = writing
          .then(() => stream.writeSSE({ event: message.event, data: toJson(message) }))
          .catch(() => undefined);
      };

      send({ event: "snapshot", data: loop.snapshot() });
      const unsubscribe = loop.subscribe(send);
      stream.onAbort(() => {
        unsubscribe();
        release();
      });
      try {
        // Hold the connection open until the page goes away. A tick goes out every second,
        // so the stream is never idle long enough for a proxy to close it.
        while (!stream.aborted) await stream.sleep(30_000);
      } finally {
        unsubscribe();
        release();
      }
    });
  });

  const sayGate = createSayGate(options.say);
  api.post(
    "/say",
    bodyLimit({
      maxSize: INTERACTION_MAX_BYTES,
      onError: (c) =>
        c.json({ error: "That request is far too big." } satisfies ErrorResponse, 413),
    }),
    async (c) => {
      const body: unknown = await c.req.json().catch(() => null);
      const request = sayRequestSchema.safeParse(body);
      if (!request.success) {
        return c.json(
          {
            error: 'Send JSON like { "shape": "should", "words": ["build-a-snowman"] }',
          } satisfies ErrorResponse,
          400,
        );
      }
      const visitor = clientKey(c);
      const waitSeconds = limiter.take(visitor);
      if (waitSeconds > 0) {
        c.header("Retry-After", waitSeconds.toString());
        return c.json(
          { error: "That's a lot of chatter! Try again in a moment." } satisfies ErrorResponse,
          429,
        );
      }
      const said = request.data;
      const verdict = sayGate.check(
        visitor,
        `${said.shape}:${said.words.join("+")}`,
        options.now(),
      );
      if (!verdict.allowed) {
        const name = loop.snapshot().pet.name;
        return c.json(
          {
            error: `${name} has heard plenty from you today. Come back tomorrow!`,
          } satisfies ErrorResponse,
          429,
        );
      }
      const result = loop.say(said, verdict);
      if (!result.ok) return c.json({ error: result.error } satisfies ErrorResponse, 400);
      return c.json({ reply: result.reply } satisfies SayResponse);
    },
  );

  api.post(
    "/interactions",
    // Middleware for this route only (≈ an endpoint filter): refuse a big body unread.
    bodyLimit({
      maxSize: INTERACTION_MAX_BYTES,
      onError: (c) =>
        c.json({ error: "That request is far too big." } satisfies ErrorResponse, 413),
    }),
    async (c) => {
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
    },
  );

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
