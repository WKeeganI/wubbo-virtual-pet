import {
  createRng,
  describeEvent,
  interact,
  moveObject,
  tick,
  type BrainEvent,
  type InteractionKind,
  type PetState,
  type Vec2,
  type World,
} from "@wubbo/brain";

export interface LogLine {
  readonly atMs: number;
  readonly text: string;
}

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
  /** Advances by `realSeconds` of wall-clock time, scaled by the speed. */
  advance(realSeconds: number): void;
  setSpeed(speed: Speed): void;
  interact(kind: Exclude<InteractionKind, "throwBall">): void;
  /** Throws the ball to a new spot. */
  throwBall(to: Vec2): void;
}

/**
 * Runs the brain in the browser: owns the pet's state, the world, the seeded RNG and the
 * simulated clock, and keeps a short log. The 3D scene and HUD only read from it.
 * (In M3 the server takes this job over and the browser just listens.)
 */
export function createPetSim(options: PetSimOptions): PetSim {
  const rng = createRng(options.seed);
  const logLimit = options.logLimit ?? 8;
  let state = options.pet;
  let world = options.world;
  let nowMs = options.startMs;
  let speed: Speed = 1;
  let log: LogLine[] = [];
  let lastLoggedAction: string | null = null;

  function record(events: readonly BrainEvent[]) {
    for (const event of events) {
      if (event.type === "decided") {
        // "Starts sitting" five times in a row says nothing new: log only a change of action.
        if (event.decision.actionId === lastLoggedAction) continue;
        lastLoggedAction = event.decision.actionId;
      }
      const text = describeEvent(event, state.name);
      if (text) log = [{ atMs: event.atMs, text }, ...log].slice(0, logLimit);
    }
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

    interact(kind) {
      const result = interact(state, kind, nowMs);
      state = result.state;
      record([result.event]);
    },

    throwBall(to) {
      world = moveObject(world, "ball", to);
      const result = interact(state, "throwBall", nowMs);
      state = result.state;
      record([result.event]);
    },
  };
}

/** Whether the pet is busy with the ball right now (the ball can't be thrown then). */
export function isPlayingWithBall(state: PetState): boolean {
  return state.activity.kind !== "idle" && state.activity.commitment.objectId === "ball";
}
