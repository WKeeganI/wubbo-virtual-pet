import { describe, expect, it } from "vitest";
import type { BrainEvent } from "./events.ts";
import { createPet, type PetState } from "./pet.ts";
import { createRng } from "./rng.ts";
import { simulate } from "./simulate.ts";
import { distance } from "./planet.ts";
import { travelDistance } from "./paths.ts";
import { createStarterWorld, HOME } from "./starter-world.ts";
import { tick } from "./tick.ts";
import type { ActionDef } from "./world.ts";

const world = createStarterWorld();
/** The nearest of a kind of thing to home (a berry bush, say), by name. */
function nearestNamed(name: string) {
  const found = world.objects
    .filter((o) => o.name === name)
    .sort((a, b) => distance(a.position, HOME) - distance(b.position, HOME))[0];
  if (!found) throw new Error(`no ${name} in the starter world`);
  return found;
}
const berries = nearestNamed("berry bush");
const birds = nearestNamed("bird tree");

function findAction(objectId: string, actionId: string): ActionDef {
  const action = world.objects
    .find((o) => o.id === objectId)
    ?.actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`no ${objectId}/${actionId} in the starter world`);
  return action;
}

/** A pet already partway through an action at the object's position. */
function petPerforming(
  objectId: string,
  actionId: string,
  remainingSeconds: number,
  needs = {},
): PetState {
  const object = world.objects.find((o) => o.id === objectId);
  if (!object) throw new Error(`no object ${objectId}`);
  const pet = createPet({ name: "Testy", needs, position: object.position });
  return {
    ...pet,
    activity: {
      kind: "performing",
      commitment: {
        action: findAction(objectId, actionId),
        objectId,
        target: object.position,
        path: [],
      },
      remainingSeconds,
    },
  };
}

const typesOf = (events: readonly BrainEvent[]) => events.map((e) => e.type);

describe("the tick loop", () => {
  it("an idle pet decides what to do and sets off towards it", () => {
    const pet = createPet({ name: "Testy", needs: { hunger: 10 } });
    const { state, events } = tick(pet, { world, dtSeconds: 1, nowMs: 0, rng: createRng(1) });
    expect(typesOf(events)).toEqual(["decided"]);
    expect(state.activity.kind).toBe("moving");
    expect(state.position).not.toEqual(pet.position);
  });

  it("a pet walks to an object before using it, taking as long as the walk takes", () => {
    const pet = createPet({ name: "Testy", needs: { hunger: 10 } });
    // Hungry, it heads off to eat (wherever it chose), at 1 m/s: on the way half way there,
    // and eating once it's had the whole walk.
    const decided = tick(pet, { world, dtSeconds: 1, nowMs: 0, rng: createRng(1) });
    if (decided.state.activity.kind !== "moving") throw new Error("it didn't set off");
    const { target } = decided.state.activity.commitment;
    const walk = travelDistance(world, pet.position, target);
    expect(walk).toBeGreaterThan(4);
    const halfway = Math.floor(walk / 2);
    const early = tick(pet, { world, dtSeconds: halfway, nowMs: 0, rng: createRng(1) });
    expect(typesOf(early.events)).toEqual(["decided"]);
    expect(early.state.activity.kind).toBe("moving");
    const { state, events } = tick(early.state, {
      world,
      dtSeconds: walk,
      nowMs: halfway * 1000,
      rng: createRng(1),
    });
    expect(typesOf(events)).toContain("started");
    expect(state.position).toEqual(target);
    expect(state.activity.kind).toBe("performing");
  });

  it("a pet commits to its action until it's finished, even if another need becomes urgent", () => {
    const chatting = petPerforming(birds.id, "chat", 600, { hunger: 1 });
    const halfway = tick(chatting, { world, dtSeconds: 300, nowMs: 0, rng: createRng(1) });
    expect(halfway.state.activity.kind).toBe("performing");
    expect(halfway.state.today.biomeSeconds).toEqual({});
    expect(typesOf(halfway.events)).not.toContain("decided");

    const done = tick(halfway.state, { world, dtSeconds: 300, nowMs: 300_000, rng: createRng(1) });
    expect(typesOf(done.events)).toContain("finished");
    expect(done.state.activity.kind).toBe("idle");
    // The fixture starts partway through a chat. Tally its whole duration once on completion.
    expect(Object.values(done.state.today.biomeSeconds)).toEqual([
      findAction(birds.id, "chat").durationSeconds,
    ]);
  });

  it("an action's effects are spread evenly over its duration", () => {
    // Eating takes 6 minutes and restores 45 hunger; 3 minutes in is halfway, minus decay.
    const eating = petPerforming(berries.id, "eat", 360, { hunger: 20 });
    const { state } = tick(eating, { world, dtSeconds: 180, nowMs: 0, rng: createRng(1) });
    expect(state.needs.hunger).toBeCloseTo(20 + 22.5 - 7 * (180 / 3600));
  });

  it("when an action finishes mid-tick, the pet decides its next move in the same tick", () => {
    const eating = petPerforming(berries.id, "eat", 10, { hunger: 90 });
    const { events } = tick(eating, { world, dtSeconds: 30, nowMs: 0, rng: createRng(1) });
    expect(typesOf(events).slice(0, 2)).toEqual(["finished", "decided"]);
    expect(events[1]?.atMs).toBe(10_000);
  });

  it("reports a need dropping below 20", () => {
    const chatting = petPerforming(birds.id, "chat", 700, { hunger: 20.5 });
    const { events } = tick(chatting, { world, dtSeconds: 600, nowMs: 0, rng: createRng(1) });
    expect(events).toContainEqual(expect.objectContaining({ type: "needLow", need: "hunger" }));
  });

  it("never changes the state it was given", () => {
    const pet = createPet({ name: "Testy", needs: { hunger: 10 } });
    const copy: unknown = JSON.parse(JSON.stringify(pet));
    tick(pet, { world, dtSeconds: 120, nowMs: 0, rng: createRng(1) });
    expect(pet).toEqual(copy);
  });
});

describe("determinism", () => {
  const pet = createPet({ name: "Testy" });
  const day = { pet, world, durationSeconds: 24 * 3600 };

  it("the same seed and inputs produce exactly the same day", () => {
    expect(simulate({ ...day, seed: 42 })).toEqual(simulate({ ...day, seed: 42 }));
  });

  it("a different seed produces a different day", () => {
    expect(simulate({ ...day, seed: 1 }).events).not.toEqual(simulate({ ...day, seed: 2 }).events);
  });

  it("one big tick gives the same result as many small ones", () => {
    const fine = simulate({ ...day, seed: 7, durationSeconds: 6 * 3600, stepSeconds: 1 });
    const coarse = simulate({ ...day, seed: 7, durationSeconds: 6 * 3600, stepSeconds: 600 });
    const decisions = (events: readonly BrainEvent[]) =>
      events.flatMap((e) =>
        e.type === "decided" ? [`${e.decision.actionId}@${e.atMs.toFixed(0)}`] : [],
      );
    expect(decisions(coarse.events)).toEqual(decisions(fine.events));
    expect(coarse.state.needs.hunger).toBeCloseTo(fine.state.needs.hunger, 6);
  });
});
