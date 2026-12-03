import {
  createRng,
  interact,
  moveObject,
  tick,
  type BrainEvent,
  type InteractionKind,
  type Personality,
  type PetState,
  type World,
} from "@wubbo/brain";
import { isUsingObject, logLinesFor, type LogLine, type PetSnapshot } from "@wubbo/shared";
import type { StoredPet } from "./pet-store.ts";

export interface LivePetOptions {
  readonly stored: StoredPet;
  /** The pet's latest events from the database, oldest first, to refill the log. */
  readonly recentEvents: readonly BrainEvent[];
  /**
   * Where a thrown ball lands: a number in [0, 1). The ball isn't the brain, so this
   * needn't be seeded, but the tests pass a fixed one.
   */
  readonly random: () => number;
  /** How many log lines to keep in memory. */
  readonly logLimit?: number;
}

export type InteractResult =
  | { readonly ok: true; readonly lines: readonly LogLine[]; readonly worldChanged: boolean }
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
  /** Applies name and personality from the config. */
  applySettings(name: string, personality: Personality): void;
  /** The pet as it should be saved, plus the events since the last call. */
  takeUnsaved(): { readonly pet: StoredPet; readonly events: readonly BrainEvent[] };
  /** Whether a day has ended since the last save (its digest should be saved soon). */
  hasUnsavedDigest(): boolean;
}

const DEFAULT_LOG_LIMIT = 50;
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
  const { stored, random } = options;
  const logLimit = options.logLimit ?? DEFAULT_LOG_LIMIT;
  const rng = createRng(stored.rngState);
  let state = stored.state;
  let world: World = stored.world;
  let simNowMs = stored.simNowMs;
  let unsaved: BrainEvent[] = [];

  // Refill the log from the saved events, so a restart doesn't wipe "what's been happening".
  const restored = logLinesFor(options.recentEvents, state.name, null);
  let lastActionId = restored.lastActionId;
  let log: LogLine[] = [...restored.lines].reverse().slice(0, logLimit);

  /** Records events: queues them for saving and turns them into log lines. */
  function record(events: readonly BrainEvent[]): readonly LogLine[] {
    unsaved.push(...events);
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
      let worldChanged = false;
      if (kind === "throwBall") {
        if (isUsingObject(state, "ball")) {
          return { ok: false, error: `${state.name} has the ball right now` };
        }
        const reach = world.halfSize * 0.8;
        world = moveObject(world, "ball", {
          x: (random() * 2 - 1) * reach,
          z: (random() * 2 - 1) * reach,
        });
        worldChanged = true;
      }
      const result = interact(state, kind, simNowMs);
      state = result.state;
      return { ok: true, lines: record([result.event]), worldChanged };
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
