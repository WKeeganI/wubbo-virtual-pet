import {
  createRng,
  checkSaid,
  isOpenWish,
  digestTitle,
  asleep,
  hear,
  interact,
  tick,
  type BrainEvent,
  type InteractionKind,
  type PetState,
  type Said,
  type World,
  writeDigest,
} from "@wubbo/brain";
import {
  buildWishBoard,
  type WishBoard,
  lettersFrom,
  logLinesFor,
  type DigestEntry,
  type Letter,
  type LogLine,
} from "@wubbo/shared";
import type { SayOutcome } from "../pet-view.ts";

export interface PetSimOptions {
  readonly pet: PetState;
  readonly world: World;
  readonly seed: number;
  /** Simulated time at the start, in milliseconds since day 1, 00:00. */
  readonly startMs: number;
  /** How many log lines to keep. */
  readonly logLimit?: number;
}

/** The speeds the HUD offers. 0 is paused. */
export const SPEEDS = [0, 1, 10, 60, 300] as const;
export type Speed = (typeof SPEEDS)[number];

/** Longest slice of simulated time per brain tick, so long gaps are split up evenly. */
const MAX_TICK_SECONDS = 60;

export interface PetSim {
  readonly state: PetState;
  readonly world: World;
  /** Current simulated time. */
  readonly nowMs: number;
  readonly speed: Speed;
  /** Newest first. */
  readonly log: readonly LogLine[];
  /** Daily Digests so far, newest first. Gone when the tab closes, like the rest of it. */
  readonly digests: readonly DigestEntry[];
  /** Advances by `realSeconds` of wall-clock time, scaled by the speed. */
  advance(realSeconds: number): void;
  setSpeed(speed: Speed): void;
  /** A visitor feeds, pats or throws the pet its ball. */
  interact(kind: InteractionKind): void;
  /** A visitor says something (sentence builder): the pet's reply, or why not. */
  say(said: Said): SayOutcome;
  /** What visitors said in this tab, and the pet's replies, newest first. */
  readonly mailbag: readonly Letter[];
  readonly wishBoard: WishBoard;
}

/**
 * Runs the brain in the browser: owns the pet's state, the world, the seeded RNG and the
 * simulated clock, and keeps a short log. The 3D scene and HUD only read from it.
 * Since M3 the real pet lives on the server; this is the `?local` mode, handy for trying
 * out the brain at up to 300× speed without touching it.
 */
export function createPetSim(options: PetSimOptions): PetSim {
  const rng = createRng(options.seed);
  const logLimit = options.logLimit ?? 8;
  let state = options.pet;
  const world = options.world;
  let nowMs = options.startMs;
  let speed: Speed = 1;
  let log: LogLine[] = [];
  let letters: Letter[] = [];
  // One visitor in this tab. Use the simulated day and never contact the live server.
  const wishes = new Map<string, Said & { count: number; lastAskedAt: number; grantedAt: null }>();
  const day = (ms: number) => Math.floor(ms / 86_400_000);
  let digests: DigestEntry[] = [];
  let lastLoggedAction: string | null = null;

  function record(events: readonly BrainEvent[]) {
    for (const event of events) {
      if (event.type !== "dayEnded") continue;
      const entry = {
        title: digestTitle(state.name),
        text: writeDigest(event.digest, state.name),
        facts: event.digest,
      };
      digests = [entry, ...digests];
    }
    const result = logLinesFor(events, state.name, lastLoggedAction);
    lastLoggedAction = result.lastActionId;
    if (result.lines.length > 0) log = [...[...result.lines].reverse(), ...log].slice(0, logLimit);
  }

  return {
    get state() {
      return state;
    },
    get world() {
      return world;
    },
    get nowMs() {
      return nowMs;
    },
    get speed() {
      return speed;
    },
    get log() {
      return log;
    },
    get wishBoard() {
      return buildWishBoard([...wishes.values()], state, world);
    },
    get mailbag() {
      return letters;
    },

    get digests() {
      return digests;
    },

    advance(realSeconds) {
      let remaining = realSeconds * speed;
      while (remaining > 0) {
        const dtSeconds = Math.min(remaining, MAX_TICK_SECONDS);
        const result = tick(state, { world, dtSeconds, nowMs, rng });
        state = result.state;
        record(result.events);
        nowMs += dtSeconds * 1000;
        remaining -= dtSeconds;
      }
    },

    setSpeed(newSpeed) {
      speed = newSpeed;
    },

    say(said) {
      // Any whole number picks its words: the browser may use real randomness.
      const result = hear(state, said, world, nowMs, Math.floor(Math.random() * 1000));
      if (!result.ok) return { error: result.error };
      const sentence = checkSaid(said);
      if (!("error" in sentence) && isOpenWish(sentence, world)) {
        const key = [said.shape, ...said.words].join(":");
        const previous = wishes.get(key);
        if (!previous || day(previous.lastAskedAt) !== day(nowMs)) {
          wishes.set(key, {
            ...said,
            count: (previous?.count ?? 0) + 1,
            lastAskedAt: nowMs,
            grantedAt: null,
          });
        }
      }
      state = result.state;
      record([result.event]);
      letters = [...lettersFrom([result.event]), ...letters].slice(0, 30);
      return { reply: result.reply };
    },

    interact(kind) {
      // Asleep for the night, it's left be (the HUD greys out the buttons too).
      if (asleep(state) === "night") return;
      const result = interact(state, kind, nowMs);
      state = result.state;
      record([result.event]);
    },
  };
}
