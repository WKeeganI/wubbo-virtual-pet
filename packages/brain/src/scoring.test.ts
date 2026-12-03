import { describe, expect, it } from "vitest";
import type { Needs } from "./needs.ts";
import { createPet } from "./pet.ts";
import type { Personality } from "./personality.ts";
import { createRng } from "./rng.ts";
import { decide, rankOptions } from "./scoring.ts";
import { createStarterWorld } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";
import type { World } from "./world.ts";

const world = createStarterWorld();
/** No random bonus, so these tests check the scoring itself. */
const noJitter = { ...DEFAULT_TUNING, jitter: 0 };

function choiceFor(needs: Partial<Needs>, personality: Partial<Personality> = {}, inWorld = world) {
  const pet = createPet({
    name: "Testy",
    needs: { hunger: 80, energy: 80, fun: 80, social: 80, hygiene: 80, ...needs },
    personality,
  });
  return decide(pet, inWorld, noJitter, createRng(1), 0);
}

function scoreOf(actionId: string, needs: Partial<Needs>, personality: Partial<Personality> = {}) {
  const pet = createPet({ name: "Testy", needs, personality });
  const option = rankOptions(pet, world, noJitter, createRng(1)).find(
    (o) => o.commitment.action.id === actionId,
  );
  if (!option) throw new Error(`no option ${actionId}`);
  return option.score;
}

describe("choosing what to do", () => {
  it("a hungry pet eats", () => {
    expect(choiceFor({ hunger: 15 }).decision.actionId).toBe("eat");
  });

  it("a tired pet goes to bed for a proper sleep rather than a nap", () => {
    expect(choiceFor({ energy: 15 }).decision.actionId).toBe("sleep");
  });

  it("a dirty pet heads to the pond to bathe", () => {
    expect(choiceFor({ hygiene: 10 }).decision.actionId).toBe("bathe");
  });

  it("a lonely pet goes to chat with the birds", () => {
    expect(choiceFor({ social: 10 }).decision.actionId).toBe("chat");
  });

  it("a bored pet with plenty of energy plays with the ball", () => {
    expect(choiceFor({ fun: 15 }).decision.actionId).toBe("play");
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

  it("of two identical bowls, the pet walks to the nearer one", () => {
    const bowl = world.objects.find((o) => o.id === "bowl");
    if (!bowl) throw new Error("starter world has no bowl");
    const twoBowls: World = {
      ...world,
      objects: [
        { ...bowl, id: "far-bowl", position: { x: 10, z: 10 } },
        { ...bowl, id: "near-bowl", position: { x: 1, z: 0 } },
      ],
    };
    expect(choiceFor({ hunger: 15 }, {}, twoBowls).decision.objectId).toBe("near-bowl");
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
      { ...world, freeActions: [], objects: world.objects.filter((o) => o.id === "bowl") },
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
