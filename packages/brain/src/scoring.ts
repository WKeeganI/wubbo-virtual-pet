import { NEED_MAX, NEED_NAMES, urgency, type NeedName } from "./needs.ts";
import type { Commitment, PetState } from "./pet.ts";
import { personalityMultiplier } from "./personality.ts";
import { randomBetween, type Rng } from "./rng.ts";
import type { Tuning } from "./tuning.ts";
import { distance } from "./vec.ts";
import type { World } from "./world.ts";

/** How much one need contributes to an action's appeal. */
export interface NeedContribution {
  readonly need: NeedName;
  /** The need's value when the decision was made. */
  readonly value: number;
  readonly urgency: number;
  /** How many points the action would actually restore (capped at what's missing). */
  readonly gain: number;
  /** urgency × gain / 100 */
  readonly utility: number;
}

/** Why an action got its score. Kept on every decision so the pet can explain itself. */
export interface ScoreBreakdown {
  /** The needs this action would help, biggest contribution first. */
  readonly helps: readonly NeedContribution[];
  /** Sum of the helps' utility. */
  readonly benefit: number;
  /** Personality's effect on the benefit (1 means none). */
  readonly personality: number;
  /** Cost of the action's side effects (e.g. playing uses energy). */
  readonly sideEffects: number;
  /** Cost of every need decaying while walking there and doing it. */
  readonly opportunity: number;
  /** Cost of getting up to do it (zero for things done on the spot). */
  readonly effort: number;
  /** The small random bonus. */
  readonly jitter: number;
  readonly travelSeconds: number;
}

export interface ScoredOption {
  readonly commitment: Commitment;
  readonly score: number;
  readonly breakdown: ScoreBreakdown;
}

export interface Decision {
  readonly actionId: string;
  readonly label: string;
  readonly objectId: string | null;
  readonly score: number;
  readonly breakdown: ScoreBreakdown;
  /** The second-best option, if there was one. */
  readonly runnerUp: {
    readonly actionId: string;
    readonly label: string;
    readonly objectId: string | null;
    readonly score: number;
  } | null;
  readonly decidedAtMs: number;
}

/** Every action the pet could start now, and where. Picks random spots for "anywhere" actions. */
export function listOptions(state: PetState, world: World, rng: Rng): Commitment[] {
  const options: Commitment[] = [];
  for (const object of world.objects) {
    for (const action of object.actions) {
      options.push({ action, objectId: object.id, target: object.position });
    }
  }
  for (const freeAction of world.freeActions) {
    // Destructure to drop `where`, which only matters here: the commitment stores a plain ActionDef.
    const { where, ...action } = freeAction;
    const target =
      where === "here"
        ? state.position
        : {
            x: randomBetween(rng, -world.halfSize, world.halfSize),
            z: randomBetween(rng, -world.halfSize, world.halfSize),
          };
    options.push({ action, objectId: null, target });
  }
  return options;
}

/**
 * Scores one option:
 *
 *   score = Σ urgency(need) × gain(need) / 100   (what it fixes, weighted by how badly)
 *           × personality
 *           − side effects                       (needs the action lowers)
 *           − opportunity cost                   (needs decaying while busy)
 *           − effort                             (getting up to go somewhere)
 *           + small random jitter
 */
export function scoreOption(
  state: PetState,
  commitment: Commitment,
  tuning: Tuning,
  rng: Rng,
): ScoredOption {
  const { action } = commitment;
  const helps: NeedContribution[] = [];
  let sideEffects = 0;

  for (const need of NEED_NAMES) {
    const change = action.effects[need] ?? 0;
    const value = state.needs[need];
    if (change > 0) {
      const gain = Math.min(change, NEED_MAX - value);
      const needUrgency = urgency(value);
      helps.push({
        need,
        value,
        urgency: needUrgency,
        gain,
        utility: (needUrgency * gain) / NEED_MAX,
      });
    } else if (change < 0) {
      // A side effect hurts more when that need is already low.
      sideEffects += (-change / NEED_MAX) * (0.25 + urgency(value));
    }
  }
  helps.sort((a, b) => b.utility - a.utility);

  const travelSeconds = distance(state.position, commitment.target) / tuning.walkSpeed;
  const busyHours = (travelSeconds + action.durationSeconds) / 3600;
  let opportunity = 0;
  for (const need of NEED_NAMES) {
    opportunity +=
      ((tuning.decayPerHour[need] * busyHours) / NEED_MAX) * urgency(state.needs[need]);
  }

  const onTheSpot = commitment.objectId === null && travelSeconds === 0;
  const effort = onTheSpot ? 0 : tuning.effort;
  const benefit = helps.reduce((sum, help) => sum + help.utility, 0);
  const personality = personalityMultiplier(state.personality, action.tags);
  const jitter = rng.next() * tuning.jitter;
  const score = benefit * personality - sideEffects - opportunity - effort + jitter;

  return {
    commitment,
    score,
    breakdown: {
      helps,
      benefit,
      personality,
      sideEffects,
      opportunity,
      effort,
      jitter,
      travelSeconds,
    },
  };
}

/** Scores every option, best first. */
export function rankOptions(
  state: PetState,
  world: World,
  tuning: Tuning,
  rng: Rng,
): ScoredOption[] {
  return listOptions(state, world, rng)
    .map((option) => scoreOption(state, option, tuning, rng))
    .sort((a, b) => b.score - a.score);
}

/** Picks the best option and records why. */
export function decide(
  state: PetState,
  world: World,
  tuning: Tuning,
  rng: Rng,
  nowMs: number,
): { readonly decision: Decision; readonly commitment: Commitment } {
  const [best, second] = rankOptions(state, world, tuning, rng);
  if (!best) {
    throw new Error("The world offers nothing to do: add at least one free action.");
  }
  const decision: Decision = {
    actionId: best.commitment.action.id,
    label: best.commitment.action.label,
    objectId: best.commitment.objectId,
    score: best.score,
    breakdown: best.breakdown,
    runnerUp: second
      ? {
          actionId: second.commitment.action.id,
          label: second.commitment.action.label,
          objectId: second.commitment.objectId,
          score: second.score,
        }
      : null,
    decidedAtMs: nowMs,
  };
  return { decision, commitment: best.commitment };
}
