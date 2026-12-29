import { featureStatus, PATHS } from "./evolution.ts";
import { EXPLORABLE_BIOMES } from "./biomes.ts";
import { distance, type Point } from "./planet.ts";
import { biomeMapOf, biomeOf } from "./weather.ts";
import { observe } from "./day.ts";
import type { BrainEvent } from "./events.ts";
import { likeOf } from "./memory.ts";
import { applyNeedChanges } from "./needs.ts";
import { traitAffinity } from "./personality.ts";
import type { Nudge, PetState } from "./pet.ts";
import { DEFAULT_TUNING, type Tuning } from "./tuning.ts";
import { checkSaid, sentenceText, type Said, type Sentence, type Word } from "./words.ts";
import { activityOf, type World } from "./world.ts";

/*
 * Hearing what a visitor said (words.ts): the pet makes up its own mind about it, from its
 * personality and what it has come to like, and replies in its own words, written by code.
 * Kind words cheer it up a little. Nothing here decides what it does next: a wish is just a
 * wish until an update makes it real.
 */

/** What the pet thinks of what it heard. */
export type Opinion = "loves" | "likes" | "meh" | "notKeen" | "curious";

/** How much its personality counts towards an opinion, against what it has come to like. */
const PERSONALITY_WEIGHT = 0.6;
/** Something it can't do yet is a little exciting just for being new. */
const NOVELTY = 0.1;
/** Opinions from the score: at least this much loves, likes, then meh; below, not keen. */
const LOVES_AT = 0.3;
const LIKES_AT = 0.08;
const MEH_AT = -0.12;
/** A like this strong and it sticks up for something; this low and it agrees it can go. */
const DEFENDS_AT = 0.15;
const AGREES_AT = -0.1;
/** Kind words: a little company, like a pat but smaller. */
const KIND_WORDS = { social: 6, fun: 2 };

/** The activities the world offers now: what the pet can actually do. */
export function activitiesOf(world: World): Set<string> {
  return new Set([
    ...world.freeActions.map((action) => action.id),
    ...world.objects.flatMap((object) => object.actions.map((action) => action.id)),
  ]);
}

/** A place can be narrower than a biome. The poles are the two snowy caps. */
function inPlace(world: World, at: Point, place: Word): boolean {
  if (biomeOf(world, at) !== place.biome) return false;
  const spec = world.biomes;
  switch (place.id) {
    case "place-the-north-pole":
      return at.y > 0;
    case "place-the-south-pole":
      return at.y < 0;
    case "place-the-middle-of-the-town":
      return !!spec && distance(at, spec.home) <= spec.townRadius / 2;
    case "place-the-deep-forest":
      return !!spec && distance(at, spec.home) >= 2 * spec.townRadius;
    case "place-the-big-lake": {
      const big = biomeMapOf(world)?.lakes[1];
      return !!big && distance(at, big.at) < big.radius;
    }
    default:
      return true;
  }
}

/** Test the same offer when counting a wish, granting it and cleaning up older saves. */
function offered(
  word: Word,
  world: World,
  place: Word | undefined,
  originalOnly: boolean,
): boolean {
  // A feature becomes available in an update. The pet still has to earn it.
  if (word.kind === "feature") return !originalOnly && word.feature !== undefined;
  if (!word.activity) return false;
  const id = activityOf(word.activity);
  const objects = world.objects.filter(
    (o) => (!originalOnly || o.addedIn === undefined) && o.actions.some((a) => a.id === id),
  );
  const free = world.freeActions.find(
    (a) => a.id === id && (!originalOnly || a.addedIn === undefined),
  );
  if (!place) return objects.length > 0 || !!free;
  // "Every biome" means all the places it can walk to. Nothing lives in the sky yet.
  if (place.id === "place-every-biome") {
    return EXPLORABLE_BIOMES.every((b) => objects.some((o) => biomeOf(world, o.position) === b));
  }
  if (!place.biome) return false;
  if (objects.some((o) => inPlace(world, o.position, place))) return true;
  // The two things supplied by lakeside actions live on opposite sides of the shoreline.
  if (free?.where !== "lakeside" || world.waters.length === 0) return false;
  if (id === "fish") return world.waters.some((w) => inPlace(world, w.at, place));
  return id === "sandcastle" && place.biome === "beach";
}

export function canDo(word: Word, world: World, place?: Word): boolean {
  return offered(word, world, place, false);
}

export function isOpenWish(sentence: Sentence, world: World): boolean {
  const [first, place] = sentence.words;
  return sentence.shape.purpose === "wish" && first !== undefined && !canDo(first, world, place);
}

/** Something there from the start, before any update. */
export function alwaysOffered(word: Word, world: World, place?: Word): boolean {
  return offered(word, world, place, true);
}

/** What the pet thinks of a word: from its personality, what it likes, and novelty. */
export function opinionOf(state: PetState, word: Word, world: World, place?: Word): Opinion {
  if (word.tags.length === 0) return "curious";
  const leaning = traitAffinity(state.personality, word.tags) * PERSONALITY_WEIGHT;
  const known = canDo(word, world, place);
  const like = known && word.activity ? likeOf(state.memory, word.activity) : 0;
  const score = leaning + like + (known ? 0 : NOVELTY);
  if (score >= LOVES_AT) return "loves";
  if (score >= LIKES_AT) return "likes";
  if (score >= MEH_AT) return "meh";
  return "notKeen";
}

/**
 * What the pet thinks of getting rid of something already in its world: it sticks up for
 * what it likes ("loves"), agrees about what it doesn't ("notKeen"), and doesn't mind the rest.
 */
function removalOpinion(state: PetState, word: Word, world: World): Opinion {
  if (!canDo(word, world) || !word.activity) return "curious";
  const like = likeOf(state.memory, word.activity);
  if (like >= DEFENDS_AT) return "loves";
  if (like <= AGREES_AT) return "notKeen";
  return "meh";
}

/** "build a snowman" → "Build a snowman". */
function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One of the lines, chosen by `variant` (any whole number). */
function choose(lines: readonly string[], variant: number): string {
  const line = lines[Math.abs(Math.trunc(variant)) % lines.length];
  if (line === undefined) throw new Error("choose needs at least one line");
  return line;
}

/** Fills `{name}`, `{x}` and `{X}` (the word, capitalised) in a line. */
function fill(line: string, name: string, x: string): string {
  return line.replaceAll("{name}", name).replaceAll("{X}", capital(x)).replaceAll("{x}", x);
}

const WISH_LINES: Readonly<Record<Opinion, readonly string[]>> = {
  loves: [
    "Ooh, {x}? {name} is bouncing with excitement!",
    "{X}! {name} would love that more than anything.",
    "{name}'s eyes go wide at the thought of {x}.",
  ],
  likes: [
    "{X}? That sounds fun. {name} will think about it.",
    "{name} likes the sound of {x}.",
    "Ooh, {x}. Maybe one day!",
  ],
  meh: [
    "{name} tilts its head. {X}? Maybe…",
    "{X}… {name} isn't sure about that one.",
    "{name} shrugs. {X} could be all right, it supposes.",
  ],
  notKeen: [
    "{name} isn't so sure about {x}.",
    "{X}? {name} wrinkles its nose.",
    "Hmm, {x}… not really {name}'s thing.",
  ],
  curious: [
    "{X}? {name} has never heard of that, but it sounds intriguing!",
    "{name} is very curious about {x}.",
  ],
};

/** For things it can already do: "go swimming" → "{name} loves to go swimming". */
const CAN_DO_LINES: Readonly<Record<Opinion, readonly string[]>> = {
  loves: ["Great idea! {name} loves to {x}.", "{name} loves to {x}! It might go soon."],
  likes: ["Good idea! {name} likes to {x}.", "{name} might just {x} later."],
  meh: ["{name} can {x} already, but isn't fussed.", "{name} could {x}, it supposes."],
  notKeen: ["{name} can {x}, but it'd rather not.", "{name} isn't keen to {x} today."],
  curious: ["{name} could {x}. Maybe!"],
};

const REMOVE_LINES: Readonly<Record<Opinion, readonly string[]>> = {
  loves: ["Hey! {name} loves {x}!", "What? {name} thinks {x} is great!"],
  likes: ["{name} quite likes {x}, actually."],
  meh: ["{name} doesn't mind {x} either way.", "{name} shrugs. {X} is all right."],
  notKeen: ["{name} nods. {X} isn't its favourite either.", "{name} agrees about {x}."],
  curious: ["{name} hasn't tried {x} yet, so it can't say."],
};

const KIND_LINES: readonly string[] = [
  "{name} beams. Thank you!",
  "{name} does a happy little bounce.",
  "Aww! {name} goes a little pink.",
  "{name} wiggles with joy.",
];

/**
 * Its favourite of a kind of thing (a topic's tags: food, play...): the best-liked activity
 * with those tags that it actually likes, or its favourite thing overall for a topic with none.
 */
function favouriteFor(state: PetState, topic: Word, world: World): string | null {
  const tagsOf = new Map<string, readonly string[]>();
  for (const action of world.freeActions) tagsOf.set(action.id, action.tags);
  for (const object of world.objects) {
    for (const action of object.actions) tagsOf.set(action.id, action.tags);
  }
  const liked = state.memory.likes.filter(
    (like) =>
      like.like > 0 &&
      (topic.tags.length === 0 ||
        topic.tags.some((tag) => (tagsOf.get(like.key) ?? []).includes(tag))),
  );
  return liked[0]?.label ?? null;
}

/** The pet's reply to a sentence, and its opinion (for wishes and removals). */
export function replyTo(
  state: PetState,
  sentence: Sentence,
  world: World,
  variant: number,
): { readonly reply: string; readonly opinion: Opinion | null } {
  const name = state.name;
  const [first, second] = sentence.words;
  if (!first) return { reply: `${name} is listening.`, opinion: null };
  switch (sentence.shape.purpose) {
    case "wish": {
      const opinion = opinionOf(state, first, world, second);
      if (first.feature) {
        const status = featureStatus(state.looks, first.feature);
        const replies = {
          past: `${name} used to have ${first.text}!`,
          grown: `${name} already has ${first.text}!`,
          growing: `${name} is already growing ${first.text}!`,
          unearned: `${capital(first.text)}? That comes from ${PATHS[first.feature].habit}. ${name} hasn't earned it yet.`,
        };
        return { reply: replies[status], opinion };
      }
      if (sentence.shape.id === "should" && canDo(first, world)) {
        return { reply: fill(choose(CAN_DO_LINES[opinion], variant), name, first.text), opinion };
      }
      // "a castle in the deep forest"
      const what = second ? `${first.text} in ${second.text}` : first.text;
      if (second && canDo(first, world, second))
        return { reply: `${name} can already find ${what}!`, opinion };
      return { reply: fill(choose(WISH_LINES[opinion], variant), name, what), opinion };
    }
    case "remove": {
      const opinion = removalOpinion(state, first, world);
      return { reply: fill(choose(REMOVE_LINES[opinion], variant), name, first.text), opinion };
    }
    case "compliment":
      return { reply: fill(choose(KIND_LINES, variant), name, first.text), opinion: null };
    case "question": {
      const favourite = favouriteFor(state, first, world);
      return {
        reply: favourite
          ? `${name}'s favourite ${first.text} is ${favourite}!`
          : `${name} hasn't picked a favourite ${first.text} yet.`,
        opinion: null,
      };
    }
  }
}

/** The most nudges it keeps at once. */
const MOST_NUDGES = 5;

/**
 * Its nudges with `nudge` added: worn-off ones dropped, one per activity (the stronger, and
 * the later end), and only the few that end last.
 */
function addNudge(nudges: readonly Nudge[], nudge: Nudge, nowMs: number): Nudge[] {
  const same = nudges.find((n) => n.activity === nudge.activity && n.untilMs > nowMs);
  const merged = same
    ? {
        activity: nudge.activity,
        strength: Math.max(same.strength, nudge.strength),
        untilMs: Math.max(same.untilMs, nudge.untilMs),
      }
    : nudge;
  return [...nudges.filter((n) => n.untilMs > nowMs && n.activity !== nudge.activity), merged]
    .sort((a, b) => b.untilMs - a.untilMs)
    .slice(0, MOST_NUDGES);
}

export type HearResult =
  | {
      readonly ok: true;
      readonly state: PetState;
      readonly event: BrainEvent;
      readonly reply: string;
    }
  | { readonly ok: false; readonly error: string };

/**
 * The pet hears what a visitor said: checks it, makes up its mind, replies, and remembers it
 * was said (a "heard" event, for its log and Daily Digest). `variant` picks among its ways of
 * saying things: any whole number (the server uses a random one; tests a fixed one).
 */
export function hear(
  state: PetState,
  said: Said,
  world: World,
  nowMs: number,
  variant: number,
  tuning: Tuning = DEFAULT_TUNING,
): HearResult {
  const sentence = checkSaid(said);
  if ("error" in sentence) return { ok: false, error: sentence.error };
  const { reply, opinion } = replyTo(state, sentence, world, variant);
  const event: BrainEvent = {
    type: "heard",
    alreadyHere: sentence.shape.purpose === "wish" && !isOpenWish(sentence, world),
    atMs: nowMs,
    shape: sentence.shape.id,
    words: sentence.words.map((w) => w.id),
    sentence: sentenceText(sentence, state.name),
    opinion,
    reply,
  };
  const cheered =
    sentence.shape.purpose === "compliment"
      ? { ...state, needs: applyNeedChanges(state.needs, KIND_WORDS, 1) }
      : state;
  // A suggestion it liked, for something it can do now: a little pull towards doing it.
  const [first] = sentence.words;
  const strength =
    opinion === "loves" ? tuning.nudge.loves : opinion === "likes" ? tuning.nudge.likes : 0;
  const nudged =
    sentence.shape.id === "should" && first?.activity && strength > 0 && canDo(first, world)
      ? {
          ...cheered,
          nudges: addNudge(
            cheered.nudges,
            {
              activity: activityOf(first.activity),
              strength,
              untilMs: nowMs + tuning.nudge.hours * 3_600_000,
            },
            nowMs,
          ),
        }
      : cheered;
  return { ok: true, state: observe(nudged, [event], nowMs, tuning).state, event, reply };
}
