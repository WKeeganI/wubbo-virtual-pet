import { boredomFor } from "./boredom.ts";
import { likeOf } from "./memory.ts";
import { NEED_MAX, NEED_NAMES, urgency, type NeedName } from "./needs.ts";
import type { Commitment, PetState } from "./pet.ts";
import { personalityMultiplier, traitAffinity } from "./personality.ts";
import { randomBetween, type Rng } from "./rng.ts";
import type { Tuning } from "./tuning.ts";
import { distance } from "./vec.ts";
import { actionKey, type World } from "./world.ts";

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
  /** Cost of getting up to go and use an object (zero for free actions). */
  readonly effort: number;
  /** How much the pet enjoys it for its own sake (personality and likes), up to `tuning.enjoyment`. */
  readonly enjoyment: number;
  /** How bored the pet is of it from doing it lately. */
  readonly boredom: number;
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
  /** The label of something the pet was clearly bored of and didn't pick, if anything. */
  readonly boredOf: string | null;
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
 *           − effort                             (getting up to go and use something)
 *           + enjoyment                          (likes doing it, needs or not)
 *           − boredom                            (did it a lot lately)
 *           + small random jitter
 *
 * Enjoyment is added rather than multiplied in: a multiplier on the need benefit is zero when
 * every need is full, so on its own personality could never make a pet do anything for fun.
 */
export function scoreOption(
  state: PetState,
  commitment: Commitment,
  tuning: Tuning,
  rng: Rng,
  nowMs: number,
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

  // Only going to an object costs effort: wandering about is its own reward.
  const effort = commitment.objectId === null ? 0 : tuning.effort;
  const benefit = helps.reduce((sum, help) => sum + help.utility, 0);
  const personality = personalityMultiplier(state.personality, action.tags);
  const key = actionKey(commitment.objectId, action.id);
  // Enjoyment comes from the personality and from what the pet has learned to like.
  const fondness = traitAffinity(state.personality, action.tags) + likeOf(state.memory, key);
  const enjoyment = tuning.enjoyment * Math.min(1, Math.max(-1, fondness));
  const boredom = boredomFor(state.recent, key, nowMs, tuning);
  const jitter = rng.next() * tuning.jitter;
  const score =
    benefit * personality - sideEffects - opportunity - effort + enjoyment - boredom + jitter;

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
      enjoyment,
      boredom,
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
  nowMs: number,
): ScoredOption[] {
  return listOptions(state, world, rng)
    .map((option) => scoreOption(state, option, tuning, rng, nowMs))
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
  const ranked = rankOptions(state, world, tuning, rng, nowMs);
  const [best, second] = ranked;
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
    boredOf: mostBoring(ranked, best, tuning),
    decidedAtMs: nowMs,
  };
  return { decision, commitment: best.commitment };
}

/** The option the pet is most bored of, if that's enough to mention and it wasn't picked. */
function mostBoring(
  ranked: readonly ScoredOption[],
  chosen: ScoredOption,
  tuning: Tuning,
): string | null {
  let worst: ScoredOption | null = null;
  for (const option of ranked) {
    if (option.breakdown.boredom > (worst?.breakdown.boredom ?? tuning.boredomMention)) {
      worst = option;
    }
  }
  if (!worst || worst.commitment.action.id === chosen.commitment.action.id) return null;
  return worst.commitment.action.label;
}
