import { describe, expect, it } from "vitest";
import { describeEvent } from "./describe.ts";
import { travel } from "./planet.ts";
import { createRng } from "./rng.ts";
import { decide, nudgeFor, rankOptions } from "./scoring.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import { alwaysOffered, hear, isOpenWish, opinionOf, type HearResult } from "./hear.ts";
import type { Like } from "./memory.ts";
import { createPet, type PetState } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { createStarterWorld } from "./starter-world.ts";
import { checkSaid, wordById, type Said } from "./words.ts";

const world = createStarterWorld();
const NOW = 10 * 3_600_000;

function pet(personality: Partial<Personality> = {}, likes: Like[] = []): PetState {
  const base = createPet({ name: "Pebble", personality });
  return { ...base, memory: { ...base.memory, likes } };
}

function word(id: string) {
  const found = wordById(id);
  if (!found) throw new Error(`no word ${id}`);
  return found;
}

function heard(who: PetState, said: Said, variant = 0): Extract<HearResult, { ok: true }> {
  const result = hear(who, said, world, NOW, variant);
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("appearance wishes", () => {
  const wish = { shape: "look-great", words: ["feature-butterfly-wings"] };
  it("forms an opinion and remembers the idea without changing its looks or choices", () => {
    const curious = pet({ curious: 1, playful: 1 });
    const result = heard(curious, wish);
    expect(result.reply).toContain("butterfly wings");
    expect(result.state.today.heard.wishes).toEqual([
      expect.objectContaining({ about: "butterfly wings", opinion: "loves" }),
    ]);
    expect(result.state.looks).toEqual(curious.looks);
    expect(result.state.nudges).toEqual([]);
    expect(heard(pet({ lazy: 1 }), wish).event).toMatchObject({ opinion: "notKeen" });
  });

  it("distinguishes a supported feature from one already growing or fully grown", () => {
    const fins = { shape: "look-great", words: ["feature-fin-ears"] };
    const base = pet();
    const withFins = (stage: number) =>
      heard({ ...base, looks: { ...base.looks, features: [{ kind: "tide", stage }] } }, fins);
    expect(heard(base, fins).reply).toContain("hasn't earned");
    expect(
      heard({ ...base, looks: { ...base.looks, pastFeatures: ["tide"] } }, fins).reply,
    ).toContain("used to have fin ears");
    expect(withFins(1).reply).toContain("already growing fin ears");
    expect(withFins(4).reply).toContain("already has fin ears");
    expect(withFins(1).state.today.heard.wishes).toEqual([]);
  });
});

describe("what the pet thinks of a suggestion", () => {
  it("a playful pet loves the idea of building a snowman; a lazy one isn't keen on a run", () => {
    expect(opinionOf(pet({ playful: 1 }), word("build-a-snowman"), world)).toBe("loves");
    expect(opinionOf(pet({ lazy: 1 }), word("go-for-a-run"), world)).toBe("notKeen");
  });

  it("an average pet likes the sound of something new, and is so-so about what it already does", () => {
    expect(opinionOf(pet(), word("build-a-snowman"), world)).toBe("likes");
    expect(opinionOf(pet(), word("go-fishing"), world)).toBe("meh");
  });

  it("warms to something it already does when it has come to like it", () => {
    const swimmer = pet({}, [{ key: "swim", label: "swimming in the lake", like: 0.5 }]);
    expect(opinionOf(swimmer, word("go-swimming"), world)).toBe("loves");
  });

  it("is just curious about words with no meaning to it", () => {
    expect(opinionOf(pet({ playful: 1 }), word("place-the-sky"), world)).toBe("curious");
  });

  it("thinks the same of the same suggestion every time", () => {
    const foodie = pet({ foodie: 0.6 });
    const opinions = new Set([1, 2, 3].map(() => opinionOf(foodie, word("bake-a-cake"), world)));
    expect(opinions.size).toBe(1);
  });
});

describe("hearing what a visitor said", () => {
  it("replies to a wish in its own words, by name", () => {
    const { reply, event } = heard(pet({ playful: 1 }), {
      shape: "should",
      words: ["build-a-snowman"],
    });
    expect(reply).toContain("Pebble");
    expect(reply.toLowerCase()).toContain("build a snowman");
    expect(event).toMatchObject({
      type: "heard",
      shape: "should",
      words: ["build-a-snowman"],
      sentence: "Pebble, you should build a snowman.",
      opinion: "loves",
    });
  });

  it("knows when it can already do what's suggested", () => {
    const swimmer = pet({}, [{ key: "swim", label: "swimming in the lake", like: 0.5 }]);
    const { reply } = heard(swimmer, { shape: "should", words: ["go-swimming"] });
    expect(reply).toContain("loves to go swimming");
  });

  it("wishes for something somewhere name both", () => {
    const { reply } = heard(pet({ curious: 1 }), {
      shape: "there-should-be",
      words: ["a-castle", "place-the-deep-forest"],
    });
    expect(reply).toContain("a castle in the deep forest");
  });

  it("sticks up for what it likes when told it doesn't like it, and agrees about what it doesn't", () => {
    const likes = (like: number) => pet({}, [{ key: "swim", label: "swimming", like }]);
    const said = { shape: "doesnt-like", words: ["here-swimming"] };
    expect(heard(likes(0.5), said).event).toMatchObject({ opinion: "loves" });
    expect(heard(likes(0.5), said).reply).toMatch(/loves|great/);
    expect(heard(likes(-0.3), said).event).toMatchObject({ opinion: "notKeen" });
  });

  it("is cheered a little by kind words, and remembers them", () => {
    const before = pet();
    const { state } = heard(before, { shape: "compliment", words: ["compliment-fluffy"] });
    expect(state.needs.social).toBeGreaterThan(before.needs.social);
    expect(state.memory.shortTerm.map((m) => m.label)).toContain("was told something nice");
  });

  it("answers questions about its favourites from what it really likes", () => {
    const swimmer = pet({}, [{ key: "swim", label: "swimming in the lake", like: 0.4 }]);
    const ask = (who: PetState) =>
      heard(who, { shape: "favourite", words: ["topic-way-to-get-clean"] }).reply;
    expect(ask(swimmer)).toBe("Pebble's favourite way to get clean is swimming in the lake!");
    expect(ask(pet())).toBe("Pebble hasn't picked a favourite way to get clean yet.");
  });

  it("finds different words some of the time, but the same with the same variant", () => {
    const said = { shape: "compliment", words: ["compliment-cute"] };
    const replies = new Set([0, 1, 2, 3].map((v) => heard(pet(), said, v).reply));
    expect(replies.size).toBeGreaterThan(1);
    expect(heard(pet(), said, 5).reply).toBe(heard(pet(), said, 5).reply);
  });

  it("refuses a sentence that isn't from the list, and changes nothing", () => {
    const result = hear(pet(), { shape: "should", words: ["eat-the-moon"] }, world, NOW, 0);
    expect(result.ok).toBe(false);
  });

  it("puts what was said, and its reply, in its log", () => {
    const { event } = heard(pet({ playful: 1 }), { shape: "should", words: ["fly-a-kite"] });
    expect(describeEvent(event, "Pebble")).toMatch(/^💬 “Pebble, you should fly a kite\.” /);
  });
});

describe("nudges: suggestions it likes, for things it can do", () => {
  const swimmer = () => pet({ playful: 0.5 }, [{ key: "swim", label: "swimming", like: 0.5 }]);
  const suggestSwim = (who: PetState) =>
    heard(who, { shape: "should", words: ["go-swimming"] }).state;

  it("a suggestion it likes pulls it towards that activity for a while", () => {
    const nudged = suggestSwim(swimmer());
    expect(nudged.nudges).toEqual([
      { activity: "swim", strength: DEFAULT_TUNING.nudge.loves, untilMs: NOW + 2 * 3_600_000 },
    ]);
    expect(nudgeFor(nudged, "swim", NOW + 3_600_000)).toBe(DEFAULT_TUNING.nudge.loves);
    // Worn off after a couple of hours.
    expect(nudgeFor(nudged, "swim", NOW + 3 * 3_600_000)).toBe(0);
  });

  it("doesn't add up when many visitors suggest the same thing", () => {
    const again = suggestSwim(suggestSwim(suggestSwim(swimmer())));
    expect(again.nudges).toHaveLength(1);
    expect(nudgeFor(again, "swim", NOW)).toBe(DEFAULT_TUNING.nudge.loves);
  });

  it("isn't nudged by a wish for something it can't do yet, or something it isn't keen on", () => {
    expect(heard(swimmer(), { shape: "should", words: ["build-a-snowman"] }).state.nudges).toEqual(
      [],
    );
    const lazy = pet({ lazy: 1 });
    expect(heard(lazy, { shape: "should", words: ["play-hide-and-seek"] }).state.nudges).toEqual(
      [],
    );
  });

  it("a nudge tips a close choice its way, but never outweighs a real need", () => {
    const world = createStarterWorld();
    const lake = world.waters[0];
    if (!lake) throw new Error("no lake");
    const byTheLake = { ...swimmer(), position: travel(lake.at, 1, lake.radius + 3) };
    const scoreOf = (who: PetState, id: string) =>
      rankOptions(who, world, { ...DEFAULT_TUNING, jitter: 0 }, createRng(1), NOW).find(
        (o) => o.commitment.action.id === id,
      )?.score ?? -Infinity;
    const nudged = suggestSwim(byTheLake);
    expect(scoreOf(nudged, "swim") - scoreOf(byTheLake, "swim")).toBeCloseTo(
      DEFAULT_TUNING.nudge.loves,
    );
    // Starving: it eats, nudge or no nudge.
    const starving = { ...nudged, needs: { ...nudged.needs, hunger: 3 } };
    expect(decide(starving, world, DEFAULT_TUNING, createRng(1), NOW).decision.actionId).toBe(
      "eat",
    );
  });
});

describe("wishes and suggestions", () => {
  const sentence = (shape: string, words: string[]) => {
    const checked = checkSaid({ shape, words });
    if ("error" in checked) throw new Error(checked.error);
    return checked;
  };

  it("a wish for something new is open; a suggestion for something it can already do isn't", () => {
    expect(isOpenWish(sentence("should", ["build-a-snowman"]), world)).toBe(true);
    expect(isOpenWish(sentence("should", ["go-swimming"]), world)).toBe(false);
    expect(isOpenWish(sentence("doesnt-like", ["here-the-rain"]), world)).toBe(false);
  });

  it("only treats a thing as present where the visitor asked for it", () => {
    const open = (thing: string, place: string) =>
      isOpenWish(sentence("there-should-be", [thing, "place-" + place]), world);
    expect(open("a-castle", "the-deep-forest")).toBe(false);
    expect(open("a-castle", "the-desert")).toBe(true);
    expect(open("a-castle", "the-sky")).toBe(true);
    expect(open("a-castle", "every-biome")).toBe(true);
    expect(open("a-sandcastle", "the-beach")).toBe(false);
    expect(open("a-sandcastle", "the-town")).toBe(true);
    expect(open("penguins", "the-north-pole")).toBe(true);
    expect(open("penguins", "the-south-pole")).toBe(false);
    expect(open("a-train-station", "the-town")).toBe(false);
    expect(open("a-train-station", "the-middle-of-the-town")).toBe(true);
    expect(open("fish", "the-big-lake")).toBe(false);
    expect(open("fish", "the-forest")).toBe(true);
  });

  it("answers and tallies a new location as a wish, even if the thing exists elsewhere", () => {
    const ask = (place: string) =>
      heard(pet(), { shape: "there-should-be", words: ["a-castle", place] });
    const here = ask("place-the-forest");
    expect(here.reply).toContain("already");
    expect(here.state.today.heard.wishes).toHaveLength(0);
    const away = ask("place-the-desert");
    expect(away.event).toMatchObject({ opinion: "likes" });
    expect(away.state.today.heard.wishes[0]?.about).toBe("a castle in the desert");
  });

  it("knows what has always been in the world from what an update added", () => {
    expect(alwaysOffered(word("go-swimming"), world)).toBe(true);
    expect(alwaysOffered(word("splash-in-puddles"), world)).toBe(true);
    // The castle came with world 15: a wish for it was a real wish, now granted.
    expect(alwaysOffered(word("a-castle"), world)).toBe(false);
    expect(alwaysOffered(word("build-a-snowman"), world)).toBe(false);
  });
});
