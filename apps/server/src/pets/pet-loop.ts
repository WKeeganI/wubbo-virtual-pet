import {
  checkSaid,
  isOpenWish,
  type BrainEvent,
  type InteractionKind,
  type Said,
} from "@wubbo/brain";
import {
  buildWishBoard,
  grantUpdate,
  type WishBoard,
  type DigestEntry,
  type Letter,
  type LogLine,
  type PetSnapshot,
  type StreamMessage,
} from "@wubbo/shared";
import type { HearResult, InteractResult, LivePet } from "./live-pet.ts";
import type { PetStore } from "./pet-store.ts";

/** What the spam guard decided about a sentence (see say-gate.ts). */
export interface SayCounts {
  /** Count it towards its wish: the visitor's first time today. */
  readonly counts: boolean;
  /** Put it in the pet's log and day. */
  readonly logs: boolean;
}

export interface PetLoopOptions {
  readonly live: LivePet;
  readonly store: PetStore;
  /** Real time (Unix ms) of 00:00 on the pet's first day: its clock is `now() - this`. */
  readonly clockOriginMs: number;
  /** Real time, in Unix milliseconds. Passed in so tests can control it. */
  readonly now: () => number;
  readonly log: (message: string) => void;
  /** How often the pet ticks, in real milliseconds. Each tick is one second of pet time. */
  readonly tickMs?: number;
  /** How often to write to the database. Rarely, to spare a Raspberry Pi's SD card. */
  readonly saveEveryMs?: number;
  /** Further behind than this (e.g. the computer slept) and it catches up in big steps. */
  readonly maxBehindSeconds?: number;
  /** The most missed time to simulate; beyond that the clock just jumps. */
  readonly catchUpCapSeconds?: number;
}

export type StreamListener = (message: StreamMessage) => void;

export interface PetLoop {
  snapshot(): PetSnapshot;
  /** The latest log lines, newest first. */
  feed(limit: number): LogLine[];
  /** The latest Daily Digests, newest first. */
  digests(limit: number): DigestEntry[];
  interact(kind: InteractionKind): InteractResult;
  /** What visitors said lately, and the pet's replies, newest first. */
  mailbag(limit: number): Letter[];
  wishBoard(): WishBoard;
  /** A visitor says something; `counts` says what of it to keep. */
  say(said: Said, counts: SayCounts): HearResult;
  /** Calls `listener` with every update until the returned function is called. */
  subscribe(listener: StreamListener): () => void;
  /** Brings the pet up to the current time. The timer calls this; so do the tests. */
  update(): void;
  /** Writes the pet and its new events to the database. */
  save(): void;
  start(): void;
  /** Stops the timers and saves. */
  stop(): void;
}

const DEFAULTS = {
  tickMs: 1000,
  saveEveryMs: 30_000,
  maxBehindSeconds: 300,
  catchUpCapSeconds: 24 * 3600,
};

/**
 * Keeps one pet alive: ticks it on a timer, saves it now and then, and tells subscribers
 * (the SSE stream) what changed. The live pet does the work; this adds time and I/O.
 */
export function createPetLoop(options: PetLoopOptions): PetLoop {
  const { live, store, clockOriginMs, now, log } = options;
  const settings = { ...DEFAULTS, ...options };
  // `Set` ≈ HashSet<T>: subscribing twice with the same function is harmless.
  const listeners = new Set<StreamListener>();
  // Events from a save that failed, retried with the next one.
  let unsavedEvents: BrainEvent[] = [];
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let saveTimer: ReturnType<typeof setInterval> | null = null;

  // A short cache keeps a crowd opening the board from repeatedly reading SQLite on the Pi.
  // A new vote invalidates it immediately. The pet's tastes change only at bedtime.
  let board: { value: WishBoard; until: number } | null = null;
  function wishBoard(): WishBoard {
    const at = now();
    if (!board || at >= board.until) {
      const { pet, world } = live.snapshot();
      board = { value: buildWishBoard(store.topWishes(live.id), pet, world), until: at + 5000 };
    }
    return board.value;
  }

  function broadcast(message: StreamMessage) {
    for (const listener of listeners) {
      try {
        listener(message);
      } catch (error) {
        log(`A stream listener failed: ${String(error)}`);
      }
    }
  }

  function broadcastLines(lines: readonly LogLine[]) {
    if (lines.length > 0) broadcast({ event: "log", data: { lines: [...lines].reverse() } });
  }

  function broadcastTick() {
    broadcast({ event: "tick", data: { nowMs: live.simNowMs, pet: live.state } });
  }

  function update() {
    const target = now() - clockOriginMs;
    const behindSeconds = (target - live.simNowMs) / 1000;
    if (behindSeconds > settings.maxBehindSeconds) {
      const result = live.catchUp(target, settings.catchUpCapSeconds);
      const hours = (seconds: number) => (seconds / 3600).toFixed(1);
      log(
        `Caught up ${hours(result.simulatedSeconds)} h of missed time` +
          (result.skippedSeconds > 0 ? ` (skipped ${hours(result.skippedSeconds)} h)` : ""),
      );
      // After a long gap, pages should redraw everything rather than replay it.
      broadcast({ event: "snapshot", data: live.snapshot() });
    } else {
      broadcastLines(live.advanceTo(target, 1));
      broadcastTick();
    }
    // A finished day is worth saving straight away, so its digest can be read.
    if (live.hasUnsavedDigest()) save();
  }

  function save() {
    const { pet, events } = live.takeUnsaved();
    const toSave = [...unsavedEvents, ...events];
    try {
      store.save(pet, toSave, now());
      unsavedEvents = [];
    } catch (error) {
      unsavedEvents = toSave;
      log(`Couldn't save the pet (will retry): ${String(error)}`);
    }
  }

  return {
    snapshot: () => live.snapshot(),
    feed: (limit) => live.log(limit),
    digests: (limit) => store.recentDigests(live.id, limit),
    wishBoard,
    mailbag(limit) {
      // Rebuild the announcements from saved grants so they survive restarts and a pet
      // that tries a wish later gets an up-to-date reply. Both lists use the pet's clock.
      const news = wishBoard()
        .granted.slice(0, limit)
        .map((grant) => ({
          atMs: grant.grantedAt - clockOriginMs,
          sentence: "🎉 Wish granted — " + grant.about + "!",
          reply: grantUpdate(grant, live.state.name),
        }));
      return [...news, ...live.mailbag(limit)].sort((a, b) => b.atMs - a.atMs).slice(0, limit);
    },

    say(said, counts) {
      // Any whole number picks its words; the server may use real randomness (the brain can't).
      const variant = Math.floor(Math.random() * 1000);
      const result = live.hear(said, counts.logs, variant);
      if (!result.ok) return result;
      broadcastLines(result.lines);
      if (counts.logs) broadcastTick();
      // Open wishes and removals are counted for the wish list. Not kind words or questions,
      // and not suggestions for things it can already do: those only nudge it.
      const sentence = checkSaid(said);
      const world = live.snapshot().world;
      const listed =
        !("error" in sentence) &&
        (sentence.shape.purpose === "remove" || isOpenWish(sentence, world));
      if (counts.counts && listed) {
        try {
          store.countWish(live.id, said, now());
          board = null;
        } catch (error) {
          log(`Couldn't count a wish: ${String(error)}`);
        }
      }
      return result;
    },

    interact(kind) {
      const result = live.interact(kind);
      if (result.ok) {
        broadcastLines(result.lines);
        if (result.worldChanged)
          broadcast({ event: "world", data: { world: live.snapshot().world } });
        broadcastTick();
      }
      return result;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    update,
    save,

    start() {
      if (tickTimer) return;
      update();
      tickTimer = setInterval(update, settings.tickMs);
      saveTimer = setInterval(save, settings.saveEveryMs);
    },

    stop() {
      if (tickTimer) clearInterval(tickTimer);
      if (saveTimer) clearInterval(saveTimer);
      tickTimer = saveTimer = null;
      save();
    },
  };
}
