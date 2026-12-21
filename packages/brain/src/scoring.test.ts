import { describe, expect, it } from "vitest";
import type { RecentAction } from "./boredom.ts";
import { explainDecision } from "./describe.ts";
import type { Needs } from "./needs.ts";
import { createPet, type PetState } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { createRng } from "./rng.ts";
import { decide, listOptions, rankOptions } from "./scoring.ts";
import { distance, offset } from "./planet.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import type { World } from "./world.ts";

const world = createStarterWorld();
/** No random bonus, so these tests check the scoring itself. */
const noJitter = { ...DEFAULT_TUNING, jitter: 0 };
/** Midday on the pet's clock: these tests are about needs, not bedtime. */
const NOON = 12 * 3_600_000;

function choiceFor(needs: Partial<Needs>, personality: Partial<Personality> = {}, inWorld = world) {
  const pet = createPet({
    name: "Testy",
    needs: { hunger: 80, energy: 80, fun: 80, social: 80, hygiene: 80, ...needs },
    personality,
  });
  return decide(pet, inWorld, noJitter, createRng(1), NOON);
}

function scoreOf(actionId: string, needs: Partial<Needs>, personality: Partial<Personality> = {}) {
  const pet = createPet({ name: "Testy", needs, personality });
  const option = rankOptions(pet, world, noJitter, createRng(1), NOON).find(
    (o) => o.commitment.action.id === actionId,
  );
  if (!option) throw new Error(`no option ${actionId}`);
  return option.score;
}

describe("choosing what to do", () => {
  it("a hungry pet eats", () => {
    expect(choiceFor({ hunger: 15 }).decision.actionId).toBe("eat");
  });

  it("a tired pet in the daytime naps rather than sleeping the day away", () => {
    expect(choiceFor({ energy: 30 }).decision.actionId).toBe("nap");
  });

  it("a dirty pet goes for a wash: a bath, or a swim in the lake", () => {
    expect(["bathe", "swim"]).toContain(choiceFor({ hygiene: 10 }).decision.actionId);
  });

  it("a lonely pet goes to chat with the birds", () => {
    expect(choiceFor({ social: 10 }).decision.actionId).toBe("chat");
  });

  it("a bored pet with plenty of energy goes off to play: its ball, or its boat with a lake near", () => {
    expect(["play", "row"]).toContain(choiceFor({ fun: 15 }).decision.actionId);
  });

  it("a pet that is already full doesn't eat when nothing is pressing", () => {
    const all95 = { hunger: 95, energy: 95, fun: 95, social: 95, hygiene: 95 };
    expect(choiceFor(all95).decision.actionId).not.toBe("eat");
  });

  it("the most urgent need wins over a milder one", () => {
    expect(choiceFor({ hunger: 50, social: 10 }).decision.actionId).toBe("chat");
    expect(choiceFor({ hunger: 10, social: 50 }).decision.actionId).toBe("eat");
  });

  it("a pet eats before a long sleep when it's hungry as well as tired", () => {
    expect(choiceFor({ hunger: 25, energy: 35 }).decision.actionId).toBe("eat");
  });

  it("of two identical berry bushes, the pet walks to the nearer one", () => {
    const bush = world.objects.find((o) => o.name === "berry bush");
    if (!bush) throw new Error("starter world has no berry bushes");
    const twoBushes: World = {
      ...world,
      objects: [
        { ...bush, id: "far-bush", position: offset(HOME, 10, 10) },
        { ...bush, id: "near-bush", position: offset(HOME, 1, 0) },
      ],
    };
    expect(choiceFor({ hunger: 15 }, {}, twoBushes).decision.objectId).toBe("near-bush");
  });
});

describe("personality in decisions", () => {
  const tiredAndBored = { hunger: 80, energy: 50, fun: 50, social: 80, hygiene: 80 };

  it("an average pet that is equally tired and bored would rather play than nap", () => {
    expect(scoreOf("play", tiredAndBored)).toBeGreaterThan(scoreOf("nap", tiredAndBored));
  });

  it("a lazy pet prefers napping over playing when equally tired and bored", () => {
    const lazy = { lazy: 1 };
    expect(scoreOf("nap", tiredAndBored, lazy)).toBeGreaterThan(
      scoreOf("play", tiredAndBored, lazy),
    );
  });
});

describe("explaining a decision", () => {
  it("the breakdown names the need that drove the decision and the runner-up", () => {
    const { decision } = choiceFor({ hunger: 15 });
    expect(decision.breakdown.helps[0]?.need).toBe("hunger");
    expect(decision.breakdown.helps[0]?.value).toBe(15);
    expect(decision.runnerUp).not.toBeNull();
    expect(decision.runnerUp?.score).toBeLessThan(decision.score);
  });

  it("an action can only restore what's missing: eating at 90 hunger gains 10, not 45", () => {
    const { decision } = choiceFor(
      { hunger: 90 },
      {},
      { ...world, freeActions: [], objects: world.objects.filter((o) => o.name === "berry bush") },
    );
    expect(decision.breakdown.helps[0]?.gain).toBe(10);
  });

  it("random jitter breaks near-ties but never outweighs a real need", () => {
    const pet = createPet({ name: "Testy", needs: { hunger: 15 } });
    for (let seed = 0; seed < 50; seed++) {
      expect(decide(pet, world, DEFAULT_TUNING, createRng(seed), 0).decision.actionId).toBe("eat");
    }
  });
});

describe("enjoyment and boredom", () => {
  const content = { hunger: 80, energy: 80, fun: 80, social: 80, hygiene: 80 };
  const HOUR = 3600;

  function petWith(personality: Partial<Personality>, recent: RecentAction[] = []): PetState {
    return { ...createPet({ name: "Testy", needs: content, personality }), recent };
  }

  function option(pet: PetState, actionId: string, nowMs = NOON) {
    const found = rankOptions(pet, world, noJitter, createRng(1), nowMs).find(
      (o) => o.commitment.action.id === actionId,
    );
    if (!found) throw new Error(`no option ${actionId}`);
    return found;
  }

  it("a playful pet enjoys the ball for its own sake; an average pet doesn't", () => {
    expect(option(petWith({ playful: 1 }), "play").breakdown.enjoyment).toBeCloseTo(
      DEFAULT_TUNING.enjoyment,
    );
    expect(option(petWith({}), "play").breakdown.enjoyment).toBe(0);
  });

  it("with nothing pressing, each personality heads for its own favourite kind of thing", () => {
    const choose = (personality: Partial<Personality>) =>
      decide(petWith(personality), world, noJitter, createRng(1), NOON).decision.actionId;
    // Company: the birds in a tree, or a cat about town.
    expect(["chat", "pet-a-cat"]).toContain(choose({ sociable: 1 }));
    // A wash in a spring, or a swim.
    expect(["bathe", "swim"]).toContain(choose({ tidy: 1 }));
    // Off exploring: wandering, setting off somewhere new, or looking round a building.
    expect(["wander", "journey", "explore"]).toContain(choose({ curious: 1 }));
  });

  it("a playful pet enjoys hiding in the long grass; a lazy one doesn't", () => {
    expect(option(petWith({ playful: 1 }), "hide").breakdown.enjoyment).toBeGreaterThan(0);
    expect(option(petWith({ lazy: 1 }), "hide").breakdown.enjoyment).toBeLessThan(0);
  });

  it("the pet goes off to hide deep in a patch of long grass", () => {
    const { target } = option(petWith({ playful: 1 }), "hide").commitment;
    const meadow = world.meadows.find((m) => distance(target, m.at) < m.radius);
    expect(meadow).toBeDefined();
  });

  it("with no long grass in the world, hiding isn't an option", () => {
    const bare = { ...world, meadows: [] };
    const options = rankOptions(petWith({ playful: 1 }), bare, noJitter, createRng(1), NOON);
    expect(options.map((o) => o.commitment.action.id)).not.toContain("hide");
  });

  it("a pet that has sat for an hour is bored of sitting and does something else", () => {
    const sat = Array.from({ length: 12 }, (_, i) => ({
      key: "sit",
      atMs: NOON + i * 300_000,
      seconds: 300,
    }));
    const { decision } = decide(
      petWith({}, sat),
      world,
      noJitter,
      createRng(1),
      NOON + HOUR * 1000,
    );
    expect(decision.actionId).not.toBe("sit");
    expect(decision.boredOf).toBe("sitting and watching the world");
    expect(explainDecision(decision)).toContain("bored of sitting and watching the world");
  });

  it("a starving pet eats, even if it loves playing and is bored of eating", () => {
    const pet: PetState = {
      ...createPet({
        name: "Testy",
        needs: { ...content, hunger: 10 },
        personality: { playful: 1 },
      }),
      recent: [{ key: "berries-1-town.eat", atMs: 0, seconds: 2 * HOUR }],
    };
    expect(decide(pet, world, noJitter, createRng(1), NOON).decision.actionId).toBe("eat");
  });

  it("the why says when the pet just enjoys what it's doing", () => {
    const { decision } = decide(petWith({ sociable: 1 }), world, noJitter, createRng(1), NOON);
    expect(explainDecision(decision)).toContain("enjoys it");
  });
});

describe("day and night", () => {
  const content = { hunger: 80, energy: 80, fun: 80, social: 80, hygiene: 80 };
  const at = (hour: number) => hour * 3_600_000;
  const choose = (needs: Partial<Needs>, hour: number) =>
    decide(
      createPet({ name: "Testy", needs: { ...content, ...needs } }),
      world,
      noJitter,
      createRng(1),
      at(hour),
    ).decision;

  it("a tired pet goes to bed for the night around midnight", () => {
    expect(choose({ energy: 35 }, 0.25).actionId).toBe("sleep");
  });

  it("stays up in the evening, however tired: a night's sleep isn't on offer yet", () => {
    const tired = createPet({ name: "Testy", needs: { ...content, energy: 15 } });
    const options = listOptions(tired, world, createRng(1), at(21), noJitter);
    expect(options.some((o) => o.action.id === "sleep")).toBe(false);
    expect(choose({ energy: 15 }, 21).actionId).not.toBe("sleep");
  });

  it("would nap at four in the afternoon, but stays up and about at nine in the evening", () => {
    expect(choose({ energy: 20 }, 16).actionId).toBe("nap");
    expect(choose({ energy: 20 }, 21).actionId).not.toBe("nap");
  });

  it("a pet that's only a bit tired at noon carries on rather than napping", () => {
    expect(choose({ energy: 35 }, 12).actionId).not.toBe("nap");
  });

  it("a really tired pet at noon has a nap", () => {
    expect(choose({ energy: 20 }, 12).actionId).toBe("nap");
  });

  it("goes to bed at bedtime even when it's full of energy", () => {
    const rested = { ...content, energy: 98 };
    const lazy = createPet({ name: "Testy", needs: rested, personality: { lazy: 0.5 } });
    expect(decide(lazy, world, noJitter, createRng(1), at(1)).decision.actionId).toBe("sleep");
  });

  it("doesn't nap when it isn't tired, however much it loves a lie-down", () => {
    const rested = { ...content, energy: 98 };
    const lazy = createPet({ name: "Testy", needs: rested, personality: { lazy: 1 } });
    expect(decide(lazy, world, noJitter, createRng(1), at(12)).decision.actionId).not.toBe("nap");
  });

  it("a wide-awake pet at dawn isn't drawn back to bed", () => {
    expect(choose({ energy: 100 }, 5.5).actionId).not.toBe("sleep");
  });

  it("an exhausted pet in the middle of the day naps: no camping out for the night at lunch", () => {
    expect(choose({ energy: 5 }, 13).actionId).toBe("nap");
  });

  it("the why says it's getting late when the pet heads to bed at midnight", () => {
    expect(explainDecision(choose({ energy: 35 }, 0.25))).toContain("it's getting late");
  });

  it("at night a tired pet goes to bed properly rather than napping", () => {
    const lazy = createPet({
      name: "Testy",
      needs: { ...content, energy: 50 },
      personality: { lazy: 1 },
    });
    expect(decide(lazy, world, noJitter, createRng(1), at(0.5)).decision.actionId).toBe("sleep");
  });
});
