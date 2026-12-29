import type { Biome } from "./biomes.ts";
import type { Form } from "./evolution.ts";
import { WORD_LIST } from "./words-data.ts";
import type { ActionTag } from "./world.ts";

/*
 * What visitors can say to the pet: sentence shapes with gaps, filled from a curated list of
 * words. Visitors search the list but can only pick from it, so nothing they type is ever sent
 * or kept. Every word has a meaning the brain understands (its kind and tags), which is how the
 * pet forms an opinion of it (hear.ts).
 */

/**
 * Which gaps a word fits: things to do, things to have, things already here (only for "doesn't
 * like"), places, kind words, things to ask about and features to grow.
 */
export type WordKind = "activity" | "thing" | "here" | "place" | "compliment" | "topic" | "feature";

export interface Word {
  /** Stable id, sent instead of the text: "build-a-snowman". */
  readonly id: string;
  /** As it reads in a sentence: "build a snowman". */
  readonly text: string;
  readonly kind: WordKind;
  /** What kind of thing it is to the brain. None means the pet is just curious about it. */
  readonly tags: readonly ActionTag[];
  /** Where it belongs, if anywhere. */
  readonly biome?: Biome | undefined;
  readonly emoji?: string | undefined;
  /**
   * The activity it means (an action id, as `activityOf` gives it), if the pet does it or could
   * one day: "swim". A wish is granted when the world offers this activity in the requested place.
   */
  readonly activity?: string | undefined;
  /** Once an update supplies the growth rule and art, link the feature to that path. */
  readonly feature?: Form | undefined;
}

/** A gap in a sentence shape, and the kinds of word that fit it. */
export interface Slot {
  readonly kinds: readonly WordKind[];
  /** Shown in the gap before a word is picked: "something to do". */
  readonly hint: string;
}

/** A sentence a visitor can build. `{name}` is the pet's own name. */
export interface Shape {
  readonly id: string;
  /** Text and gaps in order: `["{name}, you should", slot]`. */
  readonly parts: readonly (string | Slot)[];
  /** What it's for: a wish, a wish to remove something, kind words, or a question. */
  readonly purpose: "wish" | "remove" | "compliment" | "question";
}

export const SHAPES: readonly Shape[] = [
  {
    id: "should",
    purpose: "wish",
    parts: ["{name}, you should", { kinds: ["activity"], hint: "something to do" }],
  },
  {
    id: "there-should-be",
    purpose: "wish",
    parts: [
      "There should be",
      { kinds: ["thing"], hint: "something" },
      "in",
      { kinds: ["place"], hint: "somewhere" },
    ],
  },
  {
    id: "look-great",
    purpose: "wish",
    parts: ["You'd look great with", { kinds: ["feature"], hint: "a feature" }],
  },
  {
    id: "doesnt-like",
    purpose: "remove",
    parts: ["{name} doesn't like", { kinds: ["here"], hint: "something" }],
  },
  {
    id: "compliment",
    purpose: "compliment",
    parts: ["You're", { kinds: ["compliment"], hint: "something nice" }, "!"],
  },
  {
    id: "favourite",
    purpose: "question",
    parts: ["What's your favourite", { kinds: ["topic"], hint: "something" }, "?"],
  },
];

/** Every word visitors can use. */
export const WORDS: readonly Word[] = WORD_LIST;

// Map ≈ Dictionary<TKey, TValue>: looked up by id when a sentence arrives.
const byId = new Map(WORDS.map((word) => [word.id, word]));

export function wordById(id: string): Word | undefined {
  return byId.get(id);
}

export function shapeById(id: string): Shape | undefined {
  return SHAPES.find((shape) => shape.id === id);
}

/** The gaps in a shape, in order. */
export function slotsOf(shape: Shape): Slot[] {
  return shape.parts.filter((part): part is Slot => typeof part !== "string");
}

/** What a visitor said: a shape and the ids of the words in its gaps, in order. */
export interface Said {
  readonly shape: string;
  readonly words: readonly string[];
}

/** A sentence that checks out: its shape and words, looked up. */
export interface Sentence {
  readonly shape: Shape;
  readonly words: readonly Word[];
}

/**
 * Checks what a visitor sent against the shapes and the word list: a known shape, one known
 * word per gap, each of a kind that fits. Returns the sentence, or why it doesn't fit.
 */
export function checkSaid(said: Said): Sentence | { readonly error: string } {
  const shape = shapeById(said.shape);
  if (!shape) return { error: "That isn't one of the sentences." };
  const slots = slotsOf(shape);
  if (said.words.length !== slots.length) return { error: "Fill in every gap." };
  const words: Word[] = [];
  for (const [i, id] of said.words.entries()) {
    const word = wordById(id);
    const slot = slots[i];
    if (!word || !slot?.kinds.includes(word.kind)) {
      return { error: "One of those words doesn't fit there." };
    }
    words.push(word);
  }
  return { shape, words };
}

/** The sentence as it reads: "Wubbo, you should build a snowman." */
export function sentenceText(sentence: Sentence, petName: string): string {
  let word = 0;
  const pieces = sentence.shape.parts.map((part) =>
    typeof part === "string"
      ? part.replaceAll("{name}", petName)
      : (sentence.words[word++]?.text ?? ""),
  );
  // Join with spaces, but no space before closing punctuation; end with a full stop if bare.
  const text = pieces.join(" ").replace(/ ([!?.,])/g, "$1");
  return /[!?.]$/.test(text) ? text : `${text}.`;
}

/**
 * What a wish or a removal is about, in plain words: "build a snowman", "a castle in the deep
 * forest", "the rain". (Its words' texts, joined as the sentence joins them.)
 */
export function wishText(sentence: Sentence): string {
  return sentence.words.map((w) => w.text).join(" in ");
}

/** How many results a search returns. */
const SEARCH_LIMIT = 30;

/**
 * Words of the given kinds matching what's been typed, best first: words starting with it,
 * then words with a word starting with it, then anywhere. Nothing typed: the first few.
 */
export function searchWords(query: string, kinds: readonly WordKind[]): Word[] {
  const q = query.trim().toLowerCase();
  const fits = WORDS.filter((word) => kinds.includes(word.kind));
  if (q === "") return fits.slice(0, SEARCH_LIMIT);
  const rank = (word: Word) => {
    const text = word.text.toLowerCase();
    if (text.startsWith(q)) return 0;
    if (text.split(/\s+/).some((part) => part.startsWith(q))) return 1;
    return text.includes(q) ? 2 : -1;
  };
  return fits
    .map((word) => ({ word, rank: rank(word) }))
    .filter((scored) => scored.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, SEARCH_LIMIT)
    .map((scored) => scored.word);
}
