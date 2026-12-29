import { describe, expect, it } from "vitest";
import { BIOMES } from "./biomes.ts";
import { FORMS } from "./evolution.ts";
import { activitiesOf } from "./hear.ts";
import { createStarterWorld } from "./starter-world.ts";
import { ACTION_TAGS } from "./world.ts";
import {
  SHAPES,
  WORDS,
  checkSaid,
  searchWords,
  sentenceText,
  slotsOf,
  type Sentence,
} from "./words.ts";

const world = createStarterWorld();

describe("the word list", () => {
  it("gives every word its own id, some text and a known kind, tags and biome", () => {
    expect(new Set(WORDS.map((w) => w.id)).size).toBe(WORDS.length);
    for (const word of WORDS) {
      expect(word.text.trim()).toBe(word.text);
      expect(word.text.length).toBeGreaterThan(0);
      for (const tag of word.tags) expect(ACTION_TAGS).toContain(tag);
      if (word.biome) expect(BIOMES).toContain(word.biome);
    }
  });

  it("links every earnable feature to exactly one word and keeps new ideas separate", () => {
    const features = WORDS.filter((w) => w.kind === "feature");
    expect(
      features
        .filter((w) => w.feature)
        .map((w) => w.feature)
        .sort(),
    ).toEqual([...FORMS].sort());
    expect(features.every((w) => w.activity === undefined)).toBe(true);
    expect(searchWords("wings", ["feature"]).map((w) => w.id)).toContain("feature-butterfly-wings");
  });

  it("never hard-codes the pet's name: the pet's own name goes in its sentences", () => {
    for (const word of WORDS) expect(word.text).not.toMatch(/Wubbo/);
  });

  it("has plenty to say: a few hundred words, with something for every gap", () => {
    expect(WORDS.length).toBeGreaterThan(300);
    for (const shape of SHAPES) {
      for (const slot of slotsOf(shape)) {
        expect(WORDS.filter((w) => slot.kinds.includes(w.kind)).length).toBeGreaterThan(5);
      }
    }
  });

  it("only offers things already in its world for 'doesn't like', each meaning something it does", () => {
    const doable = activitiesOf(world);
    for (const word of WORDS.filter((w) => w.kind === "here")) {
      expect(doable.has(word.activity ?? "")).toBe(true);
    }
  });
});

describe("building a sentence", () => {
  it("reads naturally, with the pet's own name", () => {
    const said = (shape: string, words: string[]) => {
      const sentence = checkSaid({ shape, words });
      if ("error" in sentence) throw new Error(sentence.error);
      return sentenceText(sentence, "Pebble");
    };
    expect(said("should", ["build-a-snowman"])).toBe("Pebble, you should build a snowman.");
    expect(said("there-should-be", ["a-castle", "place-the-deep-forest"])).toBe(
      "There should be a castle in the deep forest.",
    );
    expect(said("doesnt-like", ["here-the-rain"])).toBe("Pebble doesn't like the rain.");
    expect(said("look-great", ["feature-butterfly-wings"])).toBe(
      "You'd look great with butterfly wings.",
    );
    expect(said("compliment", ["compliment-fluffy"])).toBe("You're fluffy!");
    expect(said("favourite", ["topic-food"])).toBe("What's your favourite food?");
  });

  it("refuses anything that isn't a sentence from the list", () => {
    const error = (shape: string, words: string[]) => "error" in checkSaid({ shape, words });
    expect(error("shout", ["build-a-snowman"])).toBe(true);
    expect(error("should", [])).toBe(true);
    expect(error("should", ["build-a-snowman", "a-castle"])).toBe(true);
    expect(error("should", ["delete-everything"])).toBe(true);
    // A real word, but not one that fits the gap.
    expect(error("should", ["compliment-fluffy"])).toBe(true);
    expect(error("doesnt-like", ["build-a-snowman"])).toBe(true);
  });
});

describe("searching for a word", () => {
  it("puts words starting with what's typed first, then words containing a word that does", () => {
    const building = searchWords("build", ["activity"]).map((w) => w.text);
    expect(building[0]).toMatch(/^build/);
    const snowy = searchWords("snow", ["activity"]).map((w) => w.text);
    expect(snowy).toContain("build a snowman");
    expect(snowy).toContain("play in the snow");
  });

  it("only finds words that fit the gap", () => {
    for (const word of searchWords("a", ["compliment"])) expect(word.kind).toBe("compliment");
    expect(searchWords("castle", ["activity"]).every((w) => w.kind === "activity")).toBe(true);
  });

  it("offers a few to start with when nothing's typed, and nothing for gibberish", () => {
    expect(searchWords("", ["thing"]).length).toBeGreaterThan(5);
    expect(searchWords("zzqx", ["thing"])).toEqual([]);
  });
});

/** Keeps the type import used: a sentence is a shape and its words. */
export type { Sentence };
