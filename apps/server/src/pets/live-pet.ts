import {
  asleep,
  createRng,
  DEFAULT_TUNING,
  observe,
  hear,
  interact,
  tick,
  type BrainEvent,
  type InteractionKind,
  type Personality,
  type PetState,
  type Said,
  type World,
} from "@wubbo/brain";
import {
  isPlaying,
  lettersFrom,
  logLinesFor,
  type Letter,
  type LogLine,
  type PetSnapshot,
} from "@wubbo/shared";
import type { StoredPet } from "./pet-store.ts";

export interface LivePetOptions {
  readonly stored: StoredPet;
  /** The pet's latest events from the database, oldest first, to refill the log. */
  readonly recentEvents: readonly BrainEvent[];
  /**
   * What visitors said lately (`heard` events, oldest first), to refill the mailbag. Read on
   * their own: the latest events of all kinds are mostly the pet's own doings, and a few
   * hours of them hold nothing anyone said. Without them, it's refilled from `recentEvents`.
   */
  readonly recentHeard?: readonly BrainEvent[];
  /** How many log lines to keep in memory. */
  readonly logLimit?: number;
}

export type InteractResult =
  | { readonly ok: true; readonly lines: readonly LogLine[]; readonly worldChanged: boolean }
  | { readonly ok: false; readonly error: string };

export type HearResult =
  | { readonly ok: true; readonly reply: string; readonly lines: readonly LogLine[] }
  | { readonly ok: false; readonly error: string };

export interface CatchUpResult {
  readonly simulatedSeconds: number;
  /** Time beyond the cap: the clock jumps over it and the pet's needs don't change. */
  readonly skippedSeconds: number;
  readonly lines: readonly LogLine[];
}

export interface LivePet {
  readonly id: number;
  /** How far the pet has been simulated, on its own clock. */
  readonly simNowMs: number;
  readonly state: PetState;
  snapshot(): PetSnapshot;
  /** The latest log lines, newest first. */
  log(limit: number): LogLine[];
  /** Runs whole steps of `stepSeconds` up to `targetMs`. Returns new log lines, oldest first. */
  advanceTo(targetMs: number, stepSeconds: number): LogLine[];
  /** After the server was off: simulates up to `capSeconds` of the gap, then jumps the clock. */
  catchUp(targetMs: number, capSeconds: number): CatchUpResult;
  interact(kind: InteractionKind): InteractResult;
  /**
   * A visitor says something (sentence builder). With `remember`, it goes into the pet's day
   * (its log, its digest; kind words cheer it); without, the pet only replies. `variant`
   * picks among its ways of saying things.
   */
  hear(said: Said, remember: boolean, variant: number): HearResult;
  /** What visitors said lately, and its replies, newest first. */
  mailbag(limit: number): Letter[];
  /** Tells the pet of something from outside its world (a wish granted): its day and log. */
  announce(events: readonly BrainEvent[]): void;
  /** Applies name and personality from the config. */
  applySettings(name: string, personality: Personality): void;
  /** The pet as it should be saved, plus the events since the last call. */
  takeUnsaved(): { readonly pet: StoredPet; readonly events: readonly BrainEvent[] };
  /** Whether a day has ended since the last save (its digest should be saved soon). */
  hasUnsavedDigest(): boolean;
}

const DEFAULT_LOG_LIMIT = 50;
/** How many of visitors' sayings the mailbag keeps. */
export const MAILBAG_LIMIT = 30;
/** Catch-up uses bigger steps: a day is 1,440 ticks instead of 86,400. */
const CATCH_UP_STEP_SECONDS = 60;
/** Floating-point slack when comparing times. */
const EPSILON_MS = 1e-6;

/**
 * A pet that's running: the brain's state, its seeded RNG, its clock and its recent log, in
 * memory. It never reads the clock or sets timers (the loop in pet-loop.ts does), so the
 * tests can drive it step by step, like the brain itself.
 */
export function createLivePet(options: LivePetOptions): LivePet {
  const { stored } = options;
  const logLimit = options.logLimit ?? DEFAULT_LOG_LIMIT;
  const rng = createRng(stored.rngState);
  let state = stored.state;
  // The world doesn't change as the pet lives in it (it spawns what it uses, and puts it away).
  const world: World = stored.world;
  let simNowMs = stored.simNowMs;
  let unsaved: BrainEvent[] = [];

  // Refill the log from the saved events, so a restart doesn't wipe "what's been happening".
  const restored = logLinesFor(options.recentEvents, state.name, null);
  let lastActionId = restored.lastActionId;
  let log: LogLine[] = [...restored.lines].reverse().slice(0, logLimit);
  /** What visitors said lately, and its replies, newest first (refilled from saved events). */
  let letters: Letter[] = lettersFrom(options.recentHeard ?? options.recentEvents).slice(
    0,
    MAILBAG_LIMIT,
  );

  /** Records events: queues them for saving and turns them into log lines. */
  function record(events: readonly BrainEvent[]): readonly LogLine[] {
    unsaved.push(...events);
    letters = [...lettersFrom(events), ...letters].slice(0, MAILBAG_LIMIT);
    const result = logLinesFor(events, state.name, lastActionId);
    lastActionId = result.lastActionId;
    if (result.lines.length > 0) {
      log = [...[...result.lines].reverse(), ...log].slice(0, logLimit);
    }
    return result.lines;
  }

  function step(dtSeconds: number): readonly LogLine[] {
    const result = tick(state, { world, dtSeconds, nowMs: simNowMs, rng });
    state = result.state;
    simNowMs += dtSeconds * 1000;
    return record(result.events);
  }

  return {
    id: stored.id,
    get simNowMs() {
      return simNowMs;
    },
    get state() {
      return state;
    },

    snapshot() {
      return { pet: state, world, nowMs: simNowMs, log: [...log] };
    },

    log(limit) {
      return log.slice(0, limit);
    },

    advanceTo(targetMs, stepSeconds) {
      const lines: LogLine[] = [];
      while (simNowMs + stepSeconds * 1000 <= targetMs + EPSILON_MS) {
        lines.push(...step(stepSeconds));
      }
      return lines;
    },

    catchUp(targetMs, capSeconds) {
      const gapSeconds = Math.max(0, (targetMs - simNowMs) / 1000);
      const simulatedSeconds = Math.min(gapSeconds, capSeconds);
      const lines: LogLine[] = [];
      let remaining = simulatedSeconds;
      while (remaining > EPSILON_MS / 1000) {
        const dt = Math.min(CATCH_UP_STEP_SECONDS, remaining);
        lines.push(...step(dt));
        remaining -= dt;
      }
      const skippedSeconds = gapSeconds - simulatedSeconds;
      if (skippedSeconds > 0) simNowMs = targetMs;
      return { simulatedSeconds, skippedSeconds, lines };
    },

    interact(kind) {
      // Its ball is something it spawns: a throw just pops it up and sends it flying to it
      // (the page draws that), unless it's busy playing with it already.
      if (kind === "throwBall" && isPlaying(state)) {
        return { ok: false, error: `${state.name} is already playing with its ball` };
      }
      if (asleep(state) === "night") {
        return {
          ok: false,
          error: `${state.name} is asleep for the night. Come back in the morning!`,
        };
      }
      const result = interact(state, kind, simNowMs);
      state = result.state;
      return { ok: true, lines: record([result.event]), worldChanged: false };
    },

    hear(said, remember, variant) {
      const result = hear(state, said, world, simNowMs, variant);
      if (!result.ok) return result;
      if (!remember) return { ok: true, reply: result.reply, lines: [] };
      state = result.state;
      return { ok: true, reply: result.reply, lines: record([result.event]) };
    },

    mailbag(limit) {
      return letters.slice(0, limit);
    },

    announce(events) {
      state = observe(state, events, simNowMs, DEFAULT_TUNING).state;
      record(events);
    },

    applySettings(name, personality) {
      state = { ...state, name, personality };
    },

    hasUnsavedDigest() {
      return unsaved.some((event) => event.type === "dayEnded");
    },

    takeUnsaved() {
      const events = unsaved;
      unsaved = [];
      return {
        pet: { ...stored, rngState: rng.state, simNowMs, state, world },
        events,
      };
    },
  };
}
