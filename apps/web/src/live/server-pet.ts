import {
  DEFAULT_TUNING,
  HOME,
  type InteractionKind,
  type PetState,
  type Point,
  type Said,
  type World,
} from "@wubbo/brain";
import {
  API_PREFIX,
  digestsResponseSchema,
  errorResponseSchema,
  mailbagResponseSchema,
  wishBoardSchema,
  type WishBoard,
  sayResponseSchema,
  STREAM_EVENT_NAMES,
  streamMessageSchemas,
  type DigestEntry,
  type InteractionRequest,
  type Letter,
  type LogLine,
  type PetSnapshot,
  type SayRequest,
} from "@wubbo/shared";
import type { ZodType } from "zod";
import type { PetView, SayOutcome } from "../pet-view.ts";
import { createSceneClock, smoothPosition } from "./smoothing.ts";

export type ConnectionStatus = "live" | "reconnecting";

/** The server's pet, as this page sees it: a mirror kept up to date by the live stream. */
export interface ServerPet extends PetView {
  readonly status: ConnectionStatus;
  /** Moves the drawn pet towards its latest position. Call once per frame. */
  advance(dtSeconds: number): void;
  /** Asks the server to do something for the pet. Resolves to an error message, or null. */
  interact(kind: InteractionKind): Promise<string | null>;
  /** Says something to the pet (sentence builder). Resolves to its reply, or why not. */
  say(said: Said): Promise<SayOutcome>;
  /** What visitors said lately, and the pet's replies, newest first. */
  loadMailbag(): Promise<Letter[]>;
  loadWishes(): Promise<WishBoard>;
  /** The latest Daily Digests from the server, newest first. */
  loadDigests(): Promise<DigestEntry[]>;
  onStatusChange(listener: (status: ConnectionStatus) => void): void;
}

/** How many log lines the HUD shows. */
const LOG_LIMIT = 8;
/**
 * The server ticks every second. This long without a message and the connection is treated
 * as dead and reopened: a proxy (Vite's in development, Cloudflare later) can keep a
 * connection open after the server behind it has gone, so the browser never sees an error.
 */
const STALE_MS = 5000;

/**
 * Checks a stream message against the contract. A message that doesn't match is logged and
 * ignored rather than trusted (e.g. an old page talking to a newer server).
 */
function parse<T>(schema: ZodType<T>, event: Event, onMismatch: () => void): T | null {
  if (!(event instanceof MessageEvent) || typeof event.data !== "string") return null;
  const result = schema.safeParse(JSON.parse(event.data));
  if (!result.success) {
    console.warn(`Ignoring a ${event.type} message that doesn't match the API`, result.error);
    onMismatch();
    return null;
  }
  return result.data;
}

/**
 * Connects to the server's live stream and resolves once the first snapshot arrives.
 * EventSource (built into browsers) reconnects by itself if the connection drops; the
 * server then sends a fresh snapshot.
 */
export function connectToServer(timeoutMs = 8000): Promise<ServerPet> {
  return new Promise((resolve, reject) => {
    let source = new EventSource(`${API_PREFIX}/stream`);
    let lastMessageMs = Date.now();
    let snapshot: PetSnapshot | null = null;
    let state: PetState | null = null;
    let world: World | null = null;
    const clock = createSceneClock();
    let nowMs = 0;
    let lastTickMs = 0;
    let log: LogLine[] = [];
    let shownPosition: Point = HOME;
    let status: ConnectionStatus = "live";
    const statusListeners: ((status: ConnectionStatus) => void)[] = [];

    function setStatus(next: ConnectionStatus) {
      if (next === status) return;
      status = next;
      for (const listener of statusListeners) listener(next);
    }

    // Messages that arrive but don't match the contract mean this page is older (or newer)
    // than the server, e.g. an open tab after an update. Reloading fixes that.
    let mismatched = false;
    const mismatch = () => {
      mismatched = true;
    };

    const timeout = setTimeout(() => {
      clearInterval(watchdog);
      source.close();
      reject(
        new Error(
          mismatched
            ? "this page is out of date. Reload it to get the latest version"
            : "couldn't reach the Wubbo server",
        ),
      );
    }, timeoutMs);

    const watchdog = setInterval(() => {
      if (!snapshot || Date.now() - lastMessageMs < STALE_MS) return;
      setStatus("reconnecting");
      source.close();
      source = new EventSource(`${API_PREFIX}/stream`);
      listen(source);
      lastMessageMs = Date.now();
    }, 1000);

    /** Wires up a connection. Called again for each new one the watchdog opens. */
    function listen(connection: EventSource) {
      // Before the first snapshot, a connection the browser has given up on (the server's
      // not there: the dev proxy answers 502) is a failure now, not after the timeout.
      connection.addEventListener("error", () => {
        if (snapshot || connection.readyState !== EventSource.CLOSED) return;
        clearTimeout(timeout);
        clearInterval(watchdog);
        reject(new Error("couldn't reach the Wubbo server"));
      });
      connection.addEventListener("snapshot", (event) => {
        const data = parse(streamMessageSchemas.snapshot, event, mismatch);
        if (!data) return;
        const first = snapshot === null;
        snapshot = data;
        state = data.pet;
        world = data.world;
        nowMs = data.nowMs;
        lastTickMs = data.nowMs;
        clock.sync(data.nowMs, performance.now(), true);
        log = data.log.slice(0, LOG_LIMIT);
        shownPosition = data.pet.position;
        setStatus("live");
        if (first) {
          clearTimeout(timeout);
          resolve(view);
        }
      });

      connection.addEventListener("tick", (event) => {
        const data = parse(streamMessageSchemas.tick, event, mismatch);
        if (!data) return;
        state = data.pet;
        lastTickMs = data.nowMs;
        clock.sync(data.nowMs, performance.now());
        setStatus("live");
      });

      connection.addEventListener("world", (event) => {
        const data = parse(streamMessageSchemas.world, event, mismatch);
        if (data) world = data.world;
      });

      connection.addEventListener("log", (event) => {
        const data = parse(streamMessageSchemas.log, event, mismatch);
        if (data) log = [...data.lines, ...log].slice(0, LOG_LIMIT);
      });

      connection.addEventListener("error", () => {
        // Before the first snapshot, the timeout above decides when to give up.
        if (snapshot) setStatus("reconnecting");
      });

      for (const name of STREAM_EVENT_NAMES) {
        connection.addEventListener(name, () => {
          lastMessageMs = Date.now();
        });
      }
    }
    listen(source);

    /** Only handed out after the first snapshot, so state and world are always set. */
    function current(): { state: PetState; world: World } {
      if (!state || !world) throw new Error("No snapshot from the server yet");
      return { state, world };
    }

    const view: ServerPet = {
      get state() {
        const latest = current().state;
        return { ...latest, position: shownPosition };
      },
      get world() {
        return current().world;
      },
      get nowMs() {
        return nowMs;
      },
      get log() {
        return log;
      },
      speed: null,
      get status() {
        return status;
      },

      advance(dtSeconds) {
        nowMs = clock.advance(performance.now());
        const latest = current().state;
        shownPosition = smoothPosition(
          shownPosition,
          latest.position,
          DEFAULT_TUNING.walkSpeed,
          dtSeconds,
          latest.activity.kind === "moving" ? (nowMs - lastTickMs) / 1000 : undefined,
        );
      },

      async interact(kind) {
        try {
          const response = await fetch(`${API_PREFIX}/interactions`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ kind } satisfies InteractionRequest),
          });
          if (response.ok) return null;
          const body = errorResponseSchema.safeParse(await response.json().catch(() => null));
          return body.success
            ? body.data.error
            : `The server said no (${response.status.toString()})`;
        } catch {
          return "Couldn't reach the server";
        }
      },

      async say(said) {
        try {
          const response = await fetch(`${API_PREFIX}/say`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              shape: said.shape,
              words: [...said.words],
            } satisfies SayRequest),
          });
          const body: unknown = await response.json().catch(() => null);
          if (response.ok) {
            const reply = sayResponseSchema.safeParse(body);
            return reply.success ? { reply: reply.data.reply } : { error: "Odd answer" };
          }
          const error = errorResponseSchema.safeParse(body);
          return {
            error: error.success
              ? error.data.error
              : `The server said no (${response.status.toString()})`,
          };
        } catch {
          return { error: "Couldn't reach the server" };
        }
      },

      async loadWishes() {
        const response = await fetch(`${API_PREFIX}/wishes`);
        if (!response.ok) throw new Error("Couldn’t load wishes");
        return wishBoardSchema.parse(await response.json());
      },

      async loadMailbag() {
        const response = await fetch(`${API_PREFIX}/mailbag?limit=8`);
        if (!response.ok) throw new Error(`The server said no (${response.status.toString()})`);
        return mailbagResponseSchema.parse(await response.json()).letters;
      },

      async loadDigests() {
        const response = await fetch(`${API_PREFIX}/digests?limit=14`);
        if (!response.ok) throw new Error(`The server said no (${response.status.toString()})`);
        return digestsResponseSchema.parse(await response.json()).digests;
      },

      onStatusChange(listener) {
        statusListeners.push(listener);
      },
    };
  });
}
