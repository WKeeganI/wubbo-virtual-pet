import type { BrainEvent } from "./events.ts";
import type { Needs } from "./needs.ts";
import type { PetState } from "./pet.ts";
import { createRng } from "./rng.ts";
import { tick } from "./tick.ts";
import { DEFAULT_TUNING, type Tuning } from "./tuning.ts";
import type { World } from "./world.ts";

export interface SimulateOptions {
  readonly pet: PetState;
  readonly world: World;
  readonly seed: number;
  readonly durationSeconds: number;
  /** Tick size. Defaults to 10 seconds. */
  readonly stepSeconds?: number;
  /** Simulated time at the start, in milliseconds. Defaults to 0. */
  readonly startMs?: number;
  /** How often to record a snapshot of the needs. Defaults to every hour. */
  readonly snapshotEverySeconds?: number;
  readonly tuning?: Tuning;
}

export interface Snapshot {
  readonly atMs: number;
  readonly needs: Needs;
}

export interface SimulationResult {
  readonly state: PetState;
  readonly events: readonly BrainEvent[];
  readonly snapshots: readonly Snapshot[];
}

/** Runs a pet for a stretch of simulated time. Same options, same result, every time. */
export function simulate(options: SimulateOptions): SimulationResult {
  const stepSeconds = options.stepSeconds ?? 10;
  const startMs = options.startMs ?? 0;
  const snapshotEvery = options.snapshotEverySeconds ?? 3600;
  const tuning = options.tuning ?? DEFAULT_TUNING;
  const rng = createRng(options.seed);

  let pet = options.pet;
  const events: BrainEvent[] = [];
  const snapshots: Snapshot[] = [{ atMs: startMs, needs: pet.needs }];
  let elapsed = 0;
  let nextSnapshot = snapshotEvery;

  while (elapsed < options.durationSeconds) {
    const dtSeconds = Math.min(stepSeconds, options.durationSeconds - elapsed);
    const result = tick(pet, {
      world: options.world,
      dtSeconds,
      nowMs: startMs + elapsed * 1000,
      rng,
      tuning,
    });
    pet = result.state;
    events.push(...result.events);
    elapsed += dtSeconds;
    if (elapsed >= nextSnapshot) {
      snapshots.push({ atMs: startMs + elapsed * 1000, needs: pet.needs });
      nextSnapshot += snapshotEvery;
    }
  }

  return { state: pet, events, snapshots };
}
