import { boredomFor } from "./boredom.ts";
import { decayWhileDoing, nightness, perceivedNeeds } from "./clock.ts";
import { likeOf } from "./memory.ts";
import { weatherAt, type Falling } from "./weather.ts";
import { NEED_MAX, NEED_NAMES, urgency, type NeedName } from "./needs.ts";
import type { Commitment, PetState } from "./pet.ts";
import { personalityMultiplier, traitAffinity } from "./personality.ts";
import { randomBetween, type Rng } from "./rng.ts";
import type { Tuning } from "./tuning.ts";
import { isWalkable, lineIsClear, routeTo, travelDistance } from "./paths.ts";
import { distance, travel, type Point } from "./planet.ts";
import { actionKey, type ActionDef, type World, type WorldObject } from "./world.ts";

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
  /** Cost of the other needs decaying while walking there and doing it. */
  readonly opportunity: number;
  /** Cost of getting up to go and use an object (zero for free actions). */
  readonly effort: number;
  /** How much the pet enjoys it for its own sake (personality and likes), up to `tuning.enjoyment`. */
  readonly enjoyment: number;
  /** How bored the pet is of it from doing it lately. */
  readonly boredom: number;
  /** Bedtime: a proper sleep is pulled towards night and pushed away by day; naps the opposite. */
  readonly rhythm: number;
  /**
   * How much the weather puts it off: rain or snow falling where it'd be done, in the open.
   * Negative for shelter while it's coming down (the weather counts for it).
   */
  readonly weather: number;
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
  /** What was falling where the pet was when it decided, if anything. */
  readonly falling: Falling;
  readonly decidedAtMs: number;
}

/** Tries for a random spot to wander to (or hide in) before giving up on it this time. */
const SPOT_TRIES = 8;
/** How far from the middle of a patch of long grass the pet hides, as a share of its radius. */
const HIDING_DEPTH = 0.45;
/** How far the pet wanders off at a time, metres. */
const WANDER_NEAR = 3;
const WANDER_FAR = 14;

/**
 * Every action the pet could start now, and where. Objects it can't get to are left out.
 * "Anywhere" actions get a random spot it can see and walk straight to; "long grass" ones a
 * spot deep in a patch of long grass; "lakeside" ones a spot at the water's edge; "afar" ones
 * a spot a good way off, away from where the pet's been lately.
 */
export function listOptions(state: PetState, world: World, rng: Rng, nowMs = 0): Commitment[] {
  const options: Commitment[] = [];
  const falling = weatherAt(world, state.position, nowMs).falling;
  for (const object of nearestOfEachKind(state.position, world.objects)) {
    if (!Number.isFinite(travelDistance(world, state.position, object.position))) continue;
    for (const action of object.actions) {
      // Some things are only on offer in some weather (a bed indoors when it's raining).
      if (action.weather && action.weather !== falling) continue;
      options.push({ action, objectId: object.id, target: object.position, path: [] });
    }
  }
  for (const freeAction of world.freeActions) {
    // Destructure to drop `where`, which only matters here: the commitment stores a plain ActionDef.
    const { where, ...action } = freeAction;
    // Puddles only when it's raining, snow games only when it's snowing.
    if (action.weather && action.weather !== falling) continue;
    if (where === "here") {
      options.push({ action, objectId: null, target: state.position, path: [] });
      continue;
    }
    const spot =
      where === "anywhere"
        ? wanderSpot(state, world, rng)
        : where === "afar"
          ? journeySpot(state, world, rng)
          : nearbySpot(
              state,
              world,
              rng,
              where === "long grass" ? hidingSpots(world) : shoreSpots(world),
            );
    if (spot) options.push({ action, objectId: null, target: spot, path: [] });
  }
  return options;
}

/** Of several objects that are the same kind of thing (ten cottages, say), how many to weigh. */
const SAME_KIND_CHOICES = 2;
/**
 * How far away, as the crow flies, a thing can be and still be weighed at all, metres. A pet
 * out roaming doesn't think of a trip half way round the planet (and finding the way that far,
 * at every decision, would be slow).
 */
const IN_REACH = 60;

/**
 * The objects worth weighing from `here`: the nearest few of each kind (by name) within reach.
 * Ten cottages offer one thing to do, and the pet likes and tires of it the same in each, so
 * the nearest wins on the walk anyway; weighing every one would mean a search for the way to
 * each at every decision. Out of reach, only the nearest thing for each need (somewhere to
 * eat, to wash, company) is kept, so the pet can't be stranded without one.
 */
function nearestOfEachKind(here: Point, objects: readonly WorldObject[]): WorldObject[] {
  const byDistance = objects
    .map((object) => ({ object, metres: distance(here, object.position) }))
    .sort((a, b) => a.metres - b.metres);
  const kept = new Set<WorldObject>();
  const perName = new Map<string, number>();
  const offered = new Set<string>();
  for (const { object, metres } of byDistance) {
    // The nearest thing for each need (food, a wash, company, rest), however far: never
    // stranded. Fun things (the ball, the boat) only count when they're within reach.
    const forNeeds = object.actions.filter((action) =>
      Object.entries(action.effects).some(([need, change]) => need !== "fun" && change > 0),
    );
    const firstFor = forNeeds.some((action) => !offered.has(action.id));
    for (const action of forNeeds) offered.add(action.id);
    const ofItsName = perName.get(object.name) ?? 0;
    if (firstFor || (metres <= IN_REACH && ofItsName < SAME_KIND_CHOICES)) {
      kept.add(object);
      perName.set(object.name, ofItsName + 1);
    }
  }
  // In the world's own order, so ties and the jitter fall the same way as ever.
  return objects.filter((object) => kept.has(object));
}

/** How far one leg of exploring goes, metres: far enough to be somewhere new. */
const JOURNEY_NEAR = 25;
const JOURNEY_FAR = 40;

/**
 * Somewhere a good way off to explore: of a few spots `JOURNEY_NEAR`–`JOURNEY_FAR` metres away,
 * the one furthest from everywhere the pet has been lately (`recent`), so it keeps moving on
 * into new country rather than circling one spot. Null if none can be reached.
 */
function journeySpot(state: PetState, world: World, rng: Rng): Point | null {
  const been = state.recent.flatMap((r) => (r.at ? [r.at] : []));
  let best: { spot: Point; novelty: number } | null = null;
  for (let attempt = 0; attempt < SPOT_TRIES * 2; attempt++) {
    const heading = rng.next() * Math.PI * 2;
    const spot = travel(state.position, heading, randomBetween(rng, JOURNEY_NEAR, JOURNEY_FAR));
    if (!isWalkable(world, spot)) continue;
    // How new it is: how far from the nearest place it's been lately.
    const novelty = been.length === 0 ? 0 : Math.min(...been.map((b) => distance(b, spot)));
    if (!best || novelty > best.novelty) best = { spot, novelty };
  }
  // Only the one picked is checked for a way there.
  return best && Number.isFinite(travelDistance(world, state.position, best.spot))
    ? best.spot
    : null;
}

/** A random spot nearby that the pet can see and walk straight to, or null if none turned up. */
function wanderSpot(state: PetState, world: World, rng: Rng): Point | null {
  for (let attempt = 0; attempt < SPOT_TRIES; attempt++) {
    const heading = rng.next() * Math.PI * 2;
    const spot = travel(state.position, heading, randomBetween(rng, WANDER_NEAR, WANDER_FAR));
    if (isWalkable(world, spot) && lineIsClear(world, state.position, spot)) return spot;
  }
  return null;
}

/**
 * One of the nearer of some fixed `spots` (in long grass, at a lake's edge) that the pet can
 * get to, around things if need be, or null if there's none. Only the nearest few are
 * considered (on a big planet the far ones aren't worth the trip), and only the one picked
 * is checked for a way there.
 */
function nearbySpot(
  state: PetState,
  world: World,
  rng: Rng,
  spots: readonly Point[],
): Point | null {
  const nearest = spots
    .map((spot) => ({ spot, metres: distance(state.position, spot) }))
    .sort((a, b) => a.metres - b.metres)
    .slice(0, NEAREST_SPOTS);
  // Try them in a random order until one can be reached.
  while (nearest.length > 0) {
    const [pick] = nearest.splice(Math.floor(rng.next() * nearest.length), 1);
    if (pick && Number.isFinite(travelDistance(world, state.position, pick.spot))) return pick.spot;
  }
  return null;
}

/** How many of the nearest spots (to hide, to fish) the pet chooses between. */
const NEAREST_SPOTS = 6;
/** Hiding spots per patch of long grass. */
const SPOTS_PER_MEADOW = 3;
const hidingSpotsCache = new WeakMap<World["meadows"], Point[]>();

/**
 * A few fixed spots deep in each patch of long grass, where the pet can stand. Fixed rather
 * than random so each one's distance map (paths.ts) is worked out once and reused: a random
 * spot would need a fresh one at every decision.
 */
export function hidingSpots(world: World): Point[] {
  const cached = hidingSpotsCache.get(world.meadows);
  if (cached) return cached;
  const spots: Point[] = [];
  world.meadows.forEach((meadow, m) => {
    for (let i = 0; i < SPOTS_PER_MEADOW; i++) {
      // Spread round the middle, at a different angle in each patch.
      const heading = m * 1.3 + (i * Math.PI * 2) / SPOTS_PER_MEADOW;
      const spot = travel(meadow.at, heading, meadow.radius * HIDING_DEPTH);
      if (isWalkable(world, spot)) spots.push(spot);
    }
  });
  hidingSpotsCache.set(world.meadows, spots);
  return spots;
}

/** How far from the water's edge the pet stands to fish, metres: just clear of the water. */
const SHORE_GAP = 0.9;
/** About how far apart the fishing spots are round a shore, metres. */
const SHORE_SPACING = 5;
const shoreSpotsCache = new WeakMap<World["waters"], Point[]>();

/**
 * Fixed spots all round the edge of each lake, where the pet can stand and fish. Fixed for
 * the same reason as the hiding spots: each one's distance map is worked out once.
 */
export function shoreSpots(world: World): Point[] {
  const cached = shoreSpotsCache.get(world.waters);
  if (cached) return cached;
  const spots: Point[] = [];
  for (const water of world.waters) {
    const reach = water.radius + SHORE_GAP;
    const count = Math.max(4, Math.round((2 * Math.PI * reach) / SHORE_SPACING));
    for (let i = 0; i < count; i++) {
      const spot = travel(water.at, (i / count) * Math.PI * 2, reach);
      if (isWalkable(world, spot)) spots.push(spot);
    }
  }
  shoreSpotsCache.set(world.waters, spots);
  return spots;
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
 *           ± rhythm                             (a night's sleep: at night, not by day)
 *           − weather                            (rain or snow, out in the open)
 *           + small random jitter
 *
 * Enjoyment is added rather than multiplied in: a multiplier on the need benefit is zero when
 * every need is full, so on its own personality could never make a pet do anything for fun.
 */
export function scoreOption(
  state: PetState,
  world: World,
  commitment: Commitment,
  tuning: Tuning,
  rng: Rng,
  nowMs: number,
): ScoredOption {
  const { action } = commitment;
  const helps: NeedContribution[] = [];
  let sideEffects = 0;
  // How urgent needs feel depends on the time of day (sleepier at night); how much an action
  // can actually restore depends on the real values.
  const felt = perceivedNeeds(state.needs, nowMs, tuning);

  for (const need of NEED_NAMES) {
    const change = action.effects[need] ?? 0;
    const value = state.needs[need];
    if (change > 0) {
      const gain = Math.min(change, NEED_MAX - value);
      const needUrgency = urgency(felt[need]);
      helps.push({
        need,
        value,
        urgency: needUrgency,
        gain,
        utility: (needUrgency * gain) / NEED_MAX,
      });
    } else if (change < 0) {
      // A side effect hurts more when that need is already low.
      sideEffects += (-change / NEED_MAX) * (0.25 + urgency(felt[need]));
    }
  }
  helps.sort((a, b) => b.utility - a.utility);

  // How far it is to walk there, around anything in the way.
  const travelSeconds = travelDistance(world, state.position, commitment.target) / tuning.walkSpeed;
  const travelHours = travelSeconds / 3600;
  const actionHours = action.durationSeconds / 3600;
  const whileDoing = decayWhileDoing(action, tuning);
  let opportunity = 0;
  for (const need of NEED_NAMES) {
    // A need the action restores isn't neglected while doing it: its effect already allows
    // for the decay (sleeping isn't "costly" for energy).
    if ((action.effects[need] ?? 0) > 0) continue;
    const drained = tuning.decayPerHour[need] * travelHours + whileDoing[need] * actionHours;
    opportunity += (drained / NEED_MAX) * urgency(felt[need]);
  }

  // Going to an object costs effort, and so do actions that say so (settling down for a nap,
  // a trip to the lake); wandering about or off to hide is its own reward.
  const effort = commitment.objectId !== null || action.costsEffort ? tuning.effort : 0;
  const benefit = helps.reduce((sum, help) => sum + help.utility, 0);
  const personality = personalityMultiplier(state.personality, action.tags);
  const key = actionKey(commitment.objectId, action.id);
  // Enjoyment comes from the personality and from what the pet has learned to like. A
  // learned like is muted when the pet has had its fill (a meal it loved is dull when it's
  // full); personality isn't (a sociable pet chats because it's sociable, not lonely).
  const learned = tuning.likeWeight * likeOf(state.memory, key) * room(state, action);
  const fondness = traitAffinity(state.personality, action.tags) + learned;
  // A tired pet loses interest in its pastimes, so even a curious pet stops for a nap.
  const interest = action.tags.includes("rest") ? 1 : 1 - urgency(felt.energy);
  const enjoyment = tuning.enjoyment * Math.min(1, Math.max(-1, fondness)) * interest;
  const boredom = boredomFor(state.recent, key, nowMs, tuning);
  // A night's sleep belongs at night. By day it's pushed away by a flat amount, so only real
  // exhaustion beats it (otherwise the pet naps). After dark it's pulled towards it, as much
  // as the pet is really tired (squared, like urgency: a pet that woke at 4am nearly full of
  // energy isn't drawn back to bed).
  const night = nightness(nowMs, tuning);
  let rhythm = 0;
  if (tuning.sleepActionIds.includes(action.id)) {
    rhythm = tuning.bedtimePull * (night * urgency(state.needs.energy) - (1 - night));
  } else if (tuning.napActionIds.includes(action.id)) {
    // Naps are for the daytime; at night a tired pet should go to bed properly. (Written to
    // avoid -0 in full daylight: JSON can't keep the sign, so a saved pet wouldn't round-trip.)
    rhythm = night > 0 ? -tuning.bedtimePull * night : 0;
  }
  // Rain or snow puts the pet off doing things out in the open, and draws it to shelter:
  // indoors, or under a big tree. Negative means the weather counts for it (shelter while
  // it's coming down where the pet is); nothing for games the weather's the point of.
  const sheltered =
    commitment.objectId !== null &&
    world.objects.some((o) => o.id === commitment.objectId && o.sheltered === true);
  const shelterPull = sheltered
    ? tuning.weatherDislike * weatherAt(world, state.position, nowMs).intensity
    : 0;
  // (Written to avoid -0 when it's dry: JSON can't keep the sign, so a saved pet wouldn't
  // round-trip.)
  const weather = action.weather
    ? 0
    : sheltered
      ? shelterPull > 0
        ? -shelterPull
        : 0
      : tuning.weatherDislike * weatherAt(world, commitment.target, nowMs).intensity;
  const jitter = rng.next() * tuning.jitter;
  const score =
    benefit * personality -
    sideEffects -
    opportunity -
    effort +
    enjoyment -
    boredom +
    rhythm -
    weather +
    jitter;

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
      rhythm,
      weather,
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
  return listOptions(state, world, rng, nowMs)
    .map((option) => scoreOption(state, world, option, tuning, rng, nowMs))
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
    falling: weatherAt(world, state.position, nowMs).falling,
    decidedAtMs: nowMs,
  };
  // Only the chosen option needs its full route worked out.
  const { target } = best.commitment;
  const route = routeTo(world, state.position, target);
  return { decision, commitment: { ...best.commitment, path: route?.waypoints ?? [target] } };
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

/**
 * How much an action can still give, from 0 (every need it helps is full) to 1: what it
 * would actually restore over what it restores at most. 1 for actions that restore nothing.
 */
function room(state: PetState, action: ActionDef): number {
  let most = 0;
  let possible = 0;
  for (const need of NEED_NAMES) {
    const change = action.effects[need] ?? 0;
    if (change <= 0) continue;
    most += change;
    possible += Math.min(change, NEED_MAX - state.needs[need]);
  }
  return most === 0 ? 1 : possible / most;
}
