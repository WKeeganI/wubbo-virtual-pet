import { describe, expect, it } from "vitest";
import { observe } from "./day.ts";
import { writeDigest } from "./digest-story.ts";
import { newDay, type Today } from "./digest.ts";
import {
  collisionOf,
  COLLISION_WINS,
  HABIT_WINDOW,
  evolve,
  FIRST_EVOLUTION,
  FORMS,
  GROWTH_NIGHTS,
  MAX_TRAIT,
  NEWBORN_LOOKS,
  PATHS,
  type Looks,
} from "./evolution.ts";
import { activitiesOf } from "./hear.ts";
import { createPet } from "./pet.ts";
import { createStarterWorld } from "./starter-world.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

const day = newDay(0);
const action = (key: string, count = 1) => ({
  key,
  count,
  label: key,
  tags: [],
  seconds: count * 600,
});
const snowy = { ...day, biomeSeconds: { snow: 5 * 3600 } };
const swim = { ...day, activities: [action("lake.swim")] };
const nap = { ...day, activities: [action("nap")] };

function repeat(today: Today, nights: number, start: Looks = NEWBORN_LOOKS) {
  let looks = start;
  for (let i = 0; i < nights; i++) looks = evolve(looks, today, 0).looks;
  return looks;
}

describe("evolution", () => {
  it("keeps the first form and only combines it after six more qualifying days", () => {
    const frost = repeat(snowy, FIRST_EVOLUTION);
    expect(frost.recentHabits).toEqual([]);
    const almost = repeat(swim, COLLISION_WINS - 1, frost);
    expect(collisionOf(almost)).toBeNull();
    const glacier = evolve(repeat(day, 12, almost), swim, 0);
    expect(glacier.looks.form).toBe("frost");
    expect(collisionOf(glacier.looks)?.name).toBe("Glacier");
    expect(glacier.changes[0]).toContain("swimming and boating");
    expect(glacier.changes[0]).toContain("Glacier");
    expect(evolve(glacier.looks, swim, 0).changes.join(" ")).not.toContain("Glacier");
    expect(collisionOf(repeat(day, 30, glacier.looks))?.name).toBe("Glacier");
  });

  it("lets an old habit fade, then earns another mix even when growth has capped", () => {
    const frost = repeat(snowy, 20);
    const glacier = repeat(swim, 25, frost);
    expect(glacier.recentHabits).toHaveLength(HABIT_WINDOW);
    const split = evolve(repeat(snowy, 4, glacier), snowy, 0);
    expect(collisionOf(split.looks)).toBeNull();
    expect(split.changes[0]).toContain("Glacier faded");
    const forest = { ...day, biomeSeconds: { forest: 6 * 3600 } };
    expect(collisionOf(repeat(forest, 6, split.looks))?.name).toBe("Snowdrop");
    expect(collisionOf(repeat(swim, 6, split.looks))?.name).toBe("Glacier");
    expect(glacier.form).toBe("frost");
    expect(collisionOf(glacier)?.name).toBe("Glacier");
  });

  it("counts nonconsecutive days and reports the mix in that night's digest", () => {
    const frost = repeat(snowy, FIRST_EVOLUTION);
    const looks = repeat(swim, 2, repeat(snowy, 4, repeat(swim, 3, frost)));
    const pet = { ...createPet({ name: "Wubbo" }), looks, today: swim };
    const bedtime = 23 * 3600_000;
    const sleep = {
      type: "started",
      actionId: "sleep",
      atMs: bedtime,
      objectId: null,
      label: "sleeping",
    } as const;
    const result = observe(pet, [sleep], bedtime, DEFAULT_TUNING);
    const ended = result.events.find((event) => event.type === "dayEnded");
    if (!ended) throw new Error("No digest");
    expect(writeDigest(ended.digest, pet.name)).toContain("Glacier");
    expect(collisionOf(result.state.looks)?.name).toBe("Glacier");
  });

  it("grows slowly before the first transformation, then keeps its identity", () => {
    const early = repeat(snowy, FIRST_EVOLUTION - 1);
    expect(early.form).toBeNull();
    expect(early.growth.frost).toBe(MAX_TRAIT);
    const night = evolve(early, snowy, 0);
    expect(night.looks.form).toBe("frost");
    expect(night.changes.join(" ")).toContain("crystal horns");
    expect(repeat(swim, 30, night.looks).form).toBe("frost");
    expect(repeat(swim, 30).form).toBe("tide");
  });

  it("age alone cannot cause a transformation and a short phase cannot beat a stronger habit", () => {
    const quiet = repeat(day, 30);
    expect(quiet.form).toBeNull();
    expect(repeat(snowy, 5, quiet).form).toBeNull();
    const mixed = repeat(swim, 5, repeat(snowy, 8));
    expect(evolve(mixed, swim, 0).looks.form).toBeNull();
    expect(evolve(mixed, snowy, 0).looks.form).toBe("frost");
  });

  it("requires both meals and rest to grow rounder", () => {
    expect(evolve(NEWBORN_LOOKS, nap, 0).looks.growth).toEqual({});
    expect(
      evolve(NEWBORN_LOOKS, { ...nap, activities: [action("nap"), action("bowl.eat", 3)] }, 0).looks
        .growth.cloud,
    ).toBe(1);
  });

  it("earns freckles at ten desert hours, fin ears at twelve trips and keeps at most two features", () => {
    const desert = { ...day, biomeSeconds: { desert: 3600 } };
    const early = repeat(desert, 9);
    expect(evolve(early, day, 11).looks.features).toEqual([]);
    const both = evolve(early, desert, 12).looks;
    expect(both.features).toEqual([
      { kind: "tide", stage: 1 },
      { kind: "sun", stage: 1 },
    ]);
    expect(repeat(snowy, 3, both).features).toEqual([
      { kind: "tide", stage: GROWTH_NIGHTS },
      { kind: "sun", stage: GROWTH_NIGHTS },
    ]);
  });

  it("makes room for later discoveries without repeating old milestones or changing form", () => {
    const full = {
      ...repeat(swim, 14),
      features: [
        { kind: "tide", stage: GROWTH_NIGHTS },
        { kind: "sun", stage: 1 },
      ],
      desertSeconds: 36000,
    } as const;
    const next = evolve(repeat(snowy, 2, full), snowy, 12);
    expect(next.looks.features.map((f) => f.kind)).toEqual(["sun", "frost"]);
    expect(next.looks.pastFeatures).toEqual(["tide"]);
    expect(next.changes.join(" ")).toContain("fin ears faded to make room for frost tufts");
    const later = evolve(next.looks, day, 13);
    expect(later.looks.form).toBe("tide");
    expect(later.looks.pastFeatures).toEqual(["tide"]);
    expect(later.looks.features.map((f) => f.kind)).toEqual(["sun", "frost"]);
  });

  it("uses only activities the world offers in each path", () => {
    const ids = activitiesOf(createStarterWorld());
    for (const form of FORMS) {
      for (const id of Object.keys(PATHS[form].activities)) expect(ids.has(id), id).toBe(true);
    }
  });

  it("records the cause in the digest and grows only once when it dozes off again", () => {
    const pet = { ...createPet({ name: "Wubbo" }), today: swim };
    const bedtime = 23 * 3600_000;
    const sleep = {
      type: "started",
      actionId: "sleep",
      atMs: bedtime,
      objectId: null,
      label: "sleeping",
    } as const;
    const result = observe(pet, [sleep, sleep], bedtime, DEFAULT_TUNING);
    expect(pet.looks).toEqual(NEWBORN_LOOKS);
    expect(result.state.looks.nights).toBe(1);
    const ended = result.events.find((event) => event.type === "dayEnded");
    if (!ended) throw new Error("No digest");
    expect(writeDigest(ended.digest, pet.name)).toContain("shine");
    expect(result.state.today.biomeSeconds).toEqual({});
  });
});
