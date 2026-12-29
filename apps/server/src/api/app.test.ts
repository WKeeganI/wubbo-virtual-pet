import {
  digestsResponseSchema,
  errorResponseSchema,
  feedResponseSchema,
  mailbagResponseSchema,
  wishBoardSchema,
  memoriesResponseSchema,
  sayResponseSchema,
  snapshotSchema,
  streamMessageSchemas,
} from "@wubbo/shared";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../db/database.ts";
import { createLivePet } from "../pets/live-pet.ts";
import { createNewPet } from "../pets/new-pet.ts";
import { createPetLoop } from "../pets/pet-loop.ts";
import { createPetStore } from "../pets/pet-store.ts";
import { createApp } from "./app.ts";

const BORN = new Date(2026, 11, 3, 9, 0).getTime();

/** A pet, its loop and the API around it, on a clock the test controls. */
function setUp(
  options: {
    interactionsPerMinute?: number;
    webRoot?: string;
    behindCloudflare?: boolean;
    maxStreams?: number;
    maxStreamsPerVisitor?: number;
    say?: { perVisitorPerDay: number; logsPerDay: number; maxTracked: number };
  } = {},
) {
  let nowMs = BORN;
  const store = createPetStore(openDatabase(":memory:"));
  const stored = store.create(
    createNewPet({ name: "Pebble", personality: {}, seed: 42, nowMs: BORN }),
    BORN,
  );
  const live = createLivePet({ stored, recentEvents: [] });
  const loop = createPetLoop({
    live,
    store,
    clockOriginMs: stored.clockOriginMs,
    now: () => nowMs,
    log: () => undefined,
  });
  const app = createApp({
    loop,
    now: () => nowMs,
    webRoot: options.webRoot ?? null,
    ...(options.interactionsPerMinute
      ? { interactionsPerMinute: options.interactionsPerMinute }
      : {}),
    ...(options.behindCloudflare ? { behindCloudflare: true } : {}),
    ...(options.maxStreams === undefined ? {} : { maxStreams: options.maxStreams }),
    ...(options.maxStreamsPerVisitor === undefined
      ? {}
      : { maxStreamsPerVisitor: options.maxStreamsPerVisitor }),
    ...(options.say ? { say: options.say } : {}),
  });
  return {
    app,
    loop,
    store,
    // An arrow function, not a method, so it can be pulled out with `const { advance } = ...`.
    advance: (ms: number) => {
      nowMs += ms;
      loop.update();
    },
  };
}

const post = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("API", () => {
  it("GET /now returns a snapshot that matches the contract", async () => {
    const { app, advance } = setUp();
    advance(10 * 60_000);
    const response = await app.request("/api/v1/now");
    expect(response.status).toBe(200);
    const snapshot = snapshotSchema.parse(await response.json());
    expect(snapshot.pet.name).toBe("Pebble");
    expect(snapshot.nowMs).toBe(9 * 3_600_000 + 10 * 60_000);
  });

  it("GET /feed returns the latest log lines, at most as many as asked", async () => {
    const { app, advance } = setUp();
    advance(3 * 3_600_000);
    const response = await app.request("/api/v1/feed?limit=2");
    const feed = feedResponseSchema.parse(await response.json());
    expect(feed.lines).toHaveLength(2);
  });

  it("GET /memories says what the pet remembers and likes", async () => {
    const { app, loop } = setUp();
    loop.interact("pet");
    const memories = memoriesResponseSchema.parse(
      await (await app.request("/api/v1/memories")).json(),
    );
    expect(memories.favourite).toBeNull();
    expect(memories.likes).toEqual([]);
  });

  it("GET /digests has a Daily Digest once the pet has slept, saved straight away", async () => {
    const { app, store, advance } = setUp();
    const empty = digestsResponseSchema.parse(await (await app.request("/api/v1/digests")).json());
    expect(empty.digests).toEqual([]);

    // A long gap: the catch-up runs a day and more, so the pet goes to sleep at least once.
    advance(30 * 3_600_000);
    const { digests } = digestsResponseSchema.parse(
      await (await app.request("/api/v1/digests?limit=3")).json(),
    );
    expect(digests.length).toBeGreaterThan(0);
    expect(digests[0]?.title).toBe("Pebble's Daily Digest");
    expect(digests[0]?.text).toMatch(/Pebble (ate|didn.t eat)/);
    expect(store.recentDigests(1, 10).length).toBe(digests.length);
  });

  it("POST /say gets the pet's reply, puts it in its log and counts the wish", async () => {
    const { app, loop, store } = setUp();
    const said = { shape: "should", words: ["build-a-snowman"] };
    const response = await app.request("/api/v1/say", post(said));
    expect(response.status).toBe(200);
    const { reply } = sayResponseSchema.parse(await response.json());
    // Its words are picked at random from a few; every one is about the snowman.
    expect(reply.toLowerCase()).toContain("build a snowman");
    expect(loop.feed(1)[0]?.text).toContain("Pebble, you should build a snowman.");
    expect(store.topWishes(1, 5)).toEqual([
      expect.objectContaining({ shape: "should", words: ["build-a-snowman"], count: 1 }),
    ]);
  });

  it("POST /say counts a visitor once per wish a day, and stops them after their allowance", async () => {
    const { app, store } = setUp({
      say: { perVisitorPerDay: 3, logsPerDay: 100, maxTracked: 100 },
    });
    const said = post({ shape: "should", words: ["build-a-snowman"] });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await app.request("/api/v1/say", said)).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(store.topWishes(1, 5)[0]?.count).toBe(1);
  });

  it("POST /say doesn't list a suggestion for something the pet can already do as a wish", async () => {
    const { app, store } = setUp();
    const response = await app.request(
      "/api/v1/say",
      post({ shape: "should", words: ["go-swimming"] }),
    );
    expect(response.status).toBe(200);
    expect(store.topWishes(1, 5)).toEqual([]);
  });

  it("POST /say refuses words that aren't from the list, or don't fit", async () => {
    const { app } = setUp();
    for (const body of [
      { shape: "look-great", words: ["type anything here"] },
      { shape: "look-great", words: ["go-swimming"] },
      { shape: "look-great", words: ["feature-fox-ears", "feature-whiskers"] },
      { shape: "should", words: ["feature-fox-ears"] },
      { shape: "should", words: ["eat-the-moon"] },
      { shape: "should", words: ["compliment-cute"] },
      { shape: "shout", words: [] },
      { shape: "should", words: ["a", "b", "c"] },
      { text: "hello" },
    ]) {
      const response = await app.request("/api/v1/say", post(body));
      expect(response.status).toBe(400);
      errorResponseSchema.parse(await response.json());
    }
  });

  it("counts a new look once per visitor and lists it on both boards without changing the pet", async () => {
    const { app, store, loop } = setUp();
    const before = loop.snapshot().pet.looks;
    const wish = { shape: "look-great", words: ["feature-fox-ears"] };
    for (const idea of [wish, wish, { shape: "look-great", words: ["feature-fin-ears"] }]) {
      const response = await app.request("/api/v1/say", post(idea));
      expect(response.status).toBe(200);
    }
    const board = wishBoardSchema.parse(await (await app.request("/api/v1/wishes")).json());
    expect(board.looks).toEqual(board.open);
    expect(board.looks).toEqual([
      expect.objectContaining({ request: wish, count: 1, about: "fox ears", emoji: "🦊" }),
    ]);
    expect(store.topWishes(1, 10)).toHaveLength(1);
    expect(loop.snapshot().pet.looks).toEqual(before);
    expect(
      loop.mailbag(5).some((letter) => letter.sentence === "You'd look great with fox ears."),
    ).toBe(true);
  });

  it("grants a saved appearance wish once when an update adds the rule, before the pet earns it", async () => {
    const { app, loop, store } = setUp();
    const { world } = loop.snapshot();
    const fins = { shape: "look-great", words: ["feature-fin-ears"] };
    const wings = { shape: "look-great", words: ["feature-butterfly-wings"] };
    for (const wish of [fins, wings, fins]) store.countWish(1, wish, BORN);
    expect(store.dropStandingWishes(1, world)).toBe(0);
    expect(store.grantWishes(1, world, BORN + 1)).toEqual([{ about: "fin ears", count: 2 }]);
    expect(store.grantWishes(1, world, BORN + 2)).toEqual([]);
    const board = wishBoardSchema.parse(await (await app.request("/api/v1/wishes")).json());
    expect(board.looks.map((w) => w.request)).toEqual([wings]);
    expect(board.granted[0]).toMatchObject({ about: "fin ears", count: 2, feature: "unearned" });
    expect(loop.mailbag(1)[0]?.reply).toContain("hasn’t earned");
  });

  it("ranks open wishes by location and count, leaving other mail and old words off the board", async () => {
    const { app, store } = setUp({ behindCloudflare: true });
    const board = async () => {
      const response = await app.request("/api/v1/wishes");
      expect(response.status).toBe(200);
      return wishBoardSchema.parse(await response.json());
    };
    store.countWish(1, { shape: "should", words: ["retired-word"] }, BORN);
    await app.request("/api/v1/say", post({ shape: "doesnt-like", words: ["here-the-rain"] }));
    const castle = (place: string) => ({ shape: "there-should-be", words: ["a-castle", place] });
    await app.request("/api/v1/say", post(castle("place-the-forest")));
    expect(await board()).toEqual({ open: [], looks: [], granted: [] });
    await app.request("/api/v1/say", post({ shape: "should", words: ["build-a-snowman"] }));
    const wish = castle("place-the-desert");
    for (const address of ["203.0.113.1", "203.0.113.1", "203.0.113.2"]) {
      await app.request("/api/v1/say", {
        ...post(wish),
        headers: {
          "content-type": "application/json",
          "CF-Connecting-IP": address,
        },
      });
    }
    const { open } = await board();
    expect(open).toHaveLength(2);
    expect(open[0]).toEqual({
      about: "a castle in the desert",
      request: wish,
      count: 2,
      emoji: "🏰",
      opinion: "likes",
    });
    expect(open[1]?.about).toBe("build a snowman");
  });

  it("an update turns a wish into a discovery, a real visit, a digest and a lasting mailbag entry", () => {
    const { store } = setUp();
    const saved = store.loadFirst();
    if (!saved) throw new Error("Missing pet");
    const stored = {
      ...saved,
      state: {
        ...saved.state,
        discoveries: { seenWorld: 14, curious: [] },
        lifetime: { metres: 1, activities: { eat: { count: 1, label: "eating" } } },
      },
    };
    const live = createLivePet({ stored, recentEvents: [] });
    const wish = { shape: "there-should-be", words: ["a-castle", "place-the-deep-forest"] };
    store.countWish(live.id, wish, BORN);
    const grants = store.grantWishes(live.id, stored.world, BORN);
    for (const grant of grants)
      live.announce([{ type: "wishGranted", atMs: live.simNowMs, ...grant }]);
    live.catchUp(live.simNowMs + 24 * 3_600_000, 24 * 3600);
    const { pet, events } = live.takeUnsaved();
    store.save(pet, events, BORN + 24 * 3_600_000);
    const digest = store.recentDigests(live.id, 1)[0];
    expect(digest?.facts.spotted).toContain("the castle");
    expect(digest?.facts.tried).toContain("exploring the castle");
    expect(digest?.text).toContain("a castle in the deep forest");
    const reloaded = store.loadFirst();
    if (!reloaded) throw new Error("Missing save");
    const loop = createPetLoop({
      live: createLivePet({ stored: reloaded, recentEvents: [] }),
      store,
      clockOriginMs: pet.clockOriginMs,
      now: () => BORN + 24 * 3_600_000,
      log: () => undefined,
    });
    const visit = loop.wishBoard().granted[0];
    expect(visit && "times" in visit ? visit.times : 0).toBeGreaterThan(0);
    expect(loop.mailbag(1)[0]?.reply).toContain("tried exploring the castle");
    expect(store.grantWishes(live.id, stored.world, BORN + 24 * 3_600_000)).toEqual([]);
  });

  it("keeps granted wishes in the mailbag and orders their history by grant date", async () => {
    const { app, store, loop } = setUp();
    const { world } = loop.snapshot();
    store.countWish(1, { shape: "should", words: ["build-a-sandcastle"] }, BORN);
    store.grantWishes(1, world, BORN);
    store.countWish(
      1,
      { shape: "there-should-be", words: ["a-castle", "place-the-deep-forest"] },
      BORN + 1,
    );
    store.grantWishes(1, world, BORN + 2);
    const board = wishBoardSchema.parse(await (await app.request("/api/v1/wishes")).json());
    expect(board.open).toEqual([]);
    expect(board.granted.map((g) => g.about)).toEqual([
      "a castle in the deep forest",
      "build a sandcastle",
    ]);
    expect(board.granted[0]).toMatchObject({ times: 0, grantedAt: BORN + 2 });
    const { letters } = mailbagResponseSchema.parse(
      await (await app.request("/api/v1/mailbag?limit=1")).json(),
    );
    expect(letters).toHaveLength(1);
    expect(letters[0]?.sentence).toContain("a castle in the deep forest");
    expect(letters[0]?.reply).toContain("hasn’t tried");
  });

  it("GET /mailbag shows what visitors said and the replies, newest first", async () => {
    const { app } = setUp();
    await app.request("/api/v1/say", post({ shape: "compliment", words: ["compliment-fluffy"] }));
    await app.request("/api/v1/say", post({ shape: "should", words: ["fly-a-kite"] }));
    const response = await app.request("/api/v1/mailbag");
    const { letters } = mailbagResponseSchema.parse(await response.json());
    expect(letters.map((l) => l.sentence)).toEqual([
      "Pebble, you should fly a kite.",
      "You're fluffy!",
    ]);
    expect(letters.every((l) => l.reply.length > 0)).toBe(true);
  });

  it("POST /interactions feeds the pet", async () => {
    const { app, loop } = setUp();
    const hungerBefore = loop.snapshot().pet.needs.hunger;
    const response = await app.request("/api/v1/interactions", post({ kind: "feed" }));
    expect(response.status).toBe(200);
    expect(loop.snapshot().pet.needs.hunger).toBeGreaterThan(hungerBefore);
  });

  it("POST /interactions rejects something it doesn't understand", async () => {
    const { app } = setUp();
    for (const body of [{ kind: "tickle" }, {}, "feed"]) {
      const response = await app.request("/api/v1/interactions", post(body));
      expect(response.status).toBe(400);
      errorResponseSchema.parse(await response.json());
    }
  });

  it("POST /interactions is rate-limited per visitor", async () => {
    const { app } = setUp({ interactionsPerMinute: 2 });
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) {
      statuses.push((await app.request("/api/v1/interactions", post({ kind: "pet" }))).status);
    }
    expect(statuses).toEqual([200, 200, 429]);
  });

  /** Pats Wubbo as a visitor Cloudflare says is at `address`; returns the HTTP status. */
  async function patFrom(app: ReturnType<typeof setUp>["app"], address: string) {
    const request = post({ kind: "pet" });
    const headers = { ...request.headers, "CF-Connecting-IP": address };
    return (await app.request("/api/v1/interactions", { ...request, headers })).status;
  }

  it("behind Cloudflare, each visitor gets their own limit, told apart by Cloudflare's header", async () => {
    const { app } = setUp({ interactionsPerMinute: 1, behindCloudflare: true });
    expect(await patFrom(app, "203.0.113.1")).toBe(200);
    expect(await patFrom(app, "203.0.113.1")).toBe(429);
    expect(await patFrom(app, "203.0.113.2")).toBe(200);
  });

  it("not behind Cloudflare, the header is ignored, so nobody can dodge the limit with it", async () => {
    const { app } = setUp({ interactionsPerMinute: 1 });
    expect(await patFrom(app, "203.0.113.1")).toBe(200);
    expect(await patFrom(app, "203.0.113.2")).toBe(429);
  });

  it("an unknown API route is a JSON 404", async () => {
    const { app } = setUp();
    const response = await app.request("/api/v1/nope");
    expect(response.status).toBe(404);
    errorResponseSchema.parse(await response.json());
  });

  it("GET /stream starts with a snapshot, then sends updates as they happen", async () => {
    const { app, loop, advance } = setUp();
    const response = await app.request("/api/v1/stream");
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const body = response.body;
    if (!body) throw new Error("the stream has no body");
    const reader = body.pipeThrough(new TextDecoderStream()).getReader();

    advance(2000);
    loop.interact("throwBall");

    // Read until the throw's log line arrives.
    let text = "";
    while (!text.includes("caught its ball")) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
    }
    await reader.cancel();

    const messages = text
      .split("\n\n")
      .filter((chunk) => chunk.startsWith("event: "))
      .map((chunk) => {
        const [eventLine = "", dataLine = ""] = chunk.split("\n");
        return { event: eventLine.slice(7), data: JSON.parse(dataLine.slice(6)) as unknown };
      });

    expect(messages[0]?.event).toBe("snapshot");
    streamMessageSchemas.snapshot.parse(messages[0]?.data);
    const events = messages.map((m) => m.event);
    expect(events).toContain("tick");
    expect(events).toContain("log");
    for (const message of messages.slice(1)) {
      if (message.event === "tick") streamMessageSchemas.tick.parse(message.data);
      if (message.event === "world") streamMessageSchemas.world.parse(message.data);
      if (message.event === "log") streamMessageSchemas.log.parse(message.data);
    }
  });
});

describe("not being overrun", () => {
  /** Opens a live stream as the visitor Cloudflare says is at `address`. */
  const openStream = (app: ReturnType<typeof setUp>["app"], address: string) =>
    app.request("/api/v1/stream", { headers: { "CF-Connecting-IP": address } });

  /** Waits until the stream has sent its first message, then hangs up. */
  async function close(response: Response) {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("the stream has no body");
    await reader.read();
    await reader.cancel();
    // Let the server notice the hang-up.
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  it("turns away a feed, pat or throw bigger than 1 KB before reading it", async () => {
    const { app } = setUp();
    const response = await app.request(
      "/api/v1/interactions",
      post({ kind: "pet", padding: "x".repeat(2000) }),
    );
    expect(response.status).toBe(413);
    errorResponseSchema.parse(await response.json());
  });

  it("HEAD /stream leaves the visitor's place free for a live stream", async () => {
    const { app } = setUp({ maxStreams: 1, maxStreamsPerVisitor: 1 });
    const head = await app.request("/api/v1/stream", { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.body).toBeNull();

    const live = await app.request("/api/v1/stream");
    expect(live.status).toBe(200);
    await close(live);
  });

  it("lets one visitor open only so many live streams at once", async () => {
    const { app } = setUp({ behindCloudflare: true, maxStreamsPerVisitor: 2 });
    const first = await openStream(app, "203.0.113.1");
    const second = await openStream(app, "203.0.113.1");
    const third = await openStream(app, "203.0.113.1");
    expect([first.status, second.status, third.status]).toEqual([200, 200, 429]);
    // Someone else still gets in.
    const other = await openStream(app, "203.0.113.2");
    expect(other.status).toBe(200);
    for (const open of [first, second, other]) await close(open);
  });

  it("counts IPv6 visitors by their /64 block, so switching addresses doesn't get round the cap", async () => {
    const { app } = setUp({ behindCloudflare: true, maxStreamsPerVisitor: 2 });
    const first = await openStream(app, "2001:db8:1:2::aaaa");
    const second = await openStream(app, "2001:db8:1:2::bbbb");
    const third = await openStream(app, "2001:db8:1:2::cccc");
    expect([first.status, second.status, third.status]).toEqual([200, 200, 429]);
    for (const open of [first, second]) await close(open);
  });

  it("caps live streams from everyone, and frees a place when a page goes away", async () => {
    const { app } = setUp({ behindCloudflare: true, maxStreams: 2 });
    const first = await openStream(app, "203.0.113.1");
    const second = await openStream(app, "203.0.113.2");
    const full = await openStream(app, "203.0.113.3");
    expect(full.status).toBe(503);
    expect(full.headers.get("retry-after")).toBe("30");
    errorResponseSchema.parse(await full.json());

    await close(first);
    const again = await openStream(app, "203.0.113.3");
    expect(again.status).toBe(200);
    for (const open of [second, again]) await close(open);
  });

  it("sends safety headers: no showing Wubbo inside other sites, scripts only from his own", async () => {
    const { app } = setUp();
    const response = await app.request("/api/v1/health");
    const policy = response.headers.get("content-security-policy") ?? "";
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("script-src 'self'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });
});

describe("serving the web app", () => {
  /** A stand-in for apps/web/dist. */
  function fakeBuild(): string {
    const root = mkdtempSync(join(tmpdir(), "wubbo-web-"));
    mkdirSync(join(root, "assets"));
    writeFileSync(join(root, "index.html"), "<!doctype html><title>Wubbo</title>");
    writeFileSync(join(root, "assets", "index-abc123.js"), "console.log('hi')");
    return root;
  }

  it("serves the page so browsers always check for a new build", async () => {
    const { app } = setUp({ webRoot: fakeBuild() });
    const response = await app.request("/");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<title>Wubbo</title>");
    expect(response.headers.get("cache-control")).toBe("no-cache");
  });

  it("lets browsers keep the hashed asset files forever", async () => {
    const { app } = setUp({ webRoot: fakeBuild() });
    const response = await app.request("/assets/index-abc123.js");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("immutable");
  });

  it("answers any other page path with the app itself", async () => {
    const { app } = setUp({ webRoot: fakeBuild() });
    const response = await app.request("/garden");
    expect(await response.text()).toContain("<title>Wubbo</title>");
    expect(response.headers.get("cache-control")).toBe("no-cache");
  });

  it("still answers a mistyped API path with JSON, not the page", async () => {
    const { app } = setUp({ webRoot: fakeBuild() });
    const response = await app.request("/api/v1/nope");
    expect(response.status).toBe(404);
    errorResponseSchema.parse(await response.json());
  });
});

describe("pet loop", () => {
  it("saves the pet and its events, so a new loop picks up where it left off", () => {
    const { loop, store, advance } = setUp();
    advance(60 * 60_000);
    loop.interact("pet");
    loop.save();
    const saved = store.loadFirst();
    expect(saved?.simNowMs).toBe(loop.snapshot().nowMs);
    expect(saved?.state).toEqual(loop.snapshot().pet);
    expect(store.recentEvents(saved?.id ?? -1, 500).some((e) => e.type === "interacted")).toBe(
      true,
    );
  });

  it("after a long gap it catches up in big steps and sends a fresh snapshot", () => {
    const { loop, advance } = setUp();
    const messages: string[] = [];
    loop.subscribe((message) => messages.push(message.event));
    advance(8 * 3_600_000);
    expect(messages).toEqual(["snapshot"]);
    expect(loop.snapshot().nowMs).toBe(17 * 3_600_000);
  });

  it("a listener that throws doesn't stop the others", () => {
    const { loop, advance } = setUp();
    const received: string[] = [];
    loop.subscribe(() => {
      throw new Error("broken page");
    });
    loop.subscribe((message) => received.push(message.event));
    advance(1000);
    expect(received).toContain("tick");
  });
});
