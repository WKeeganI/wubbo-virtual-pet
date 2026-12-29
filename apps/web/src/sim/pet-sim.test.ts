import { createPet, createStarterWorld, STARTER_BIOMES, type Point } from "@wubbo/brain";
import { isPlaying } from "@wubbo/shared";
import { describe, expect, it } from "vitest";
import { createPetSim } from "./pet-sim.ts";

const START = 9 * 3600 * 1000;

function newSim(needs = {}, position?: Point) {
  return createPetSim({
    // (exactOptionalPropertyTypes: leave `position` out rather than pass undefined.)
    pet: createPet(position ? { name: "Pebble", needs, position } : { name: "Pebble", needs }),
    world: createStarterWorld(),
    seed: 42,
    startMs: START,
  });
}

describe("the browser simulation", () => {
  it("keeps a local board with one vote per idea per simulated day", () => {
    const sim = newSim();
    const wish = { shape: "there-should-be", words: ["a-castle", "place-the-desert"] };
    sim.say(wish);
    sim.say(wish);
    sim.say({ shape: "should", words: ["go-swimming"] });
    expect(sim.wishBoard.open.map((w) => w.count)).toEqual([1]);
    expect(newSim().wishBoard.open).toEqual([]);
    sim.setSpeed(300);
    sim.advance((24 * 3600) / 300);
    sim.say(wish);
    expect(sim.wishBoard.open.map((w) => w.count)).toEqual([2]);
  });

  it("previews appearance wishes privately and counts only new looks", () => {
    const sim = newSim();
    const wish = { shape: "look-great", words: ["feature-a-striped-tail"] };
    sim.say(wish);
    sim.say(wish);
    sim.say({ shape: "look-great", words: ["feature-fin-ears"] });
    expect(sim.wishBoard.looks).toEqual([expect.objectContaining({ request: wish, count: 1 })]);
    expect(newSim().wishBoard.looks).toEqual([]);
  });

  it("runs in real time by default", () => {
    const sim = newSim();
    sim.advance(2);
    expect(sim.nowMs).toBe(START + 2000);
  });

  it("runs faster at a higher speed", () => {
    const sim = newSim();
    sim.setSpeed(60);
    sim.advance(2);
    expect(sim.nowMs).toBe(START + 120_000);
  });

  it("stands still while paused", () => {
    const sim = newSim();
    sim.setSpeed(0);
    sim.advance(10);
    expect(sim.nowMs).toBe(START);
    expect(sim.state.activity.kind).toBe("idle");
  });

  it("catches up on a long gap (like a background tab) without losing time", () => {
    const sim = newSim();
    sim.setSpeed(60);
    sim.advance(10 * 60); // ten real minutes at 60× = ten simulated hours
    expect(sim.nowMs).toBe(START + 10 * 3600 * 1000);
    expect(sim.log.length).toBeGreaterThan(0);
  });

  it("logs the pet's decisions in its own name, newest first", () => {
    const sim = newSim({ hunger: 10 });
    sim.advance(1);
    expect(sim.log[0]?.text).toMatch(/^Pebble starts eating/);
    sim.interact("pet");
    expect(sim.log[0]?.text).toBe("Pebble got a pat");
  });

  it("logs a decision only when the pet switches to something different", () => {
    const sim = newSim({ hunger: 95, energy: 95, fun: 95, social: 95, hygiene: 95 });
    sim.setSpeed(60);
    sim.advance(60); // an hour of contented pottering about
    const starts = sim.log
      .filter((line) => line.text.startsWith("Pebble starts"))
      .map((line) => line.text.split(" (")[0]);
    expect(starts.length).toBeGreaterThan(0);
    for (let i = 1; i < starts.length; i++) expect(starts[i]).not.toBe(starts[i - 1]);
  });

  it("keeps only the most recent log lines", () => {
    const sim = newSim();
    for (let i = 0; i < 20; i++) sim.interact("feed");
    expect(sim.log).toHaveLength(8);
  });

  it("feeding changes the pet's hunger straight away", () => {
    const sim = newSim({ hunger: 30 });
    sim.interact("feed");
    expect(sim.state.needs.hunger).toBe(50);
  });

  it("throwing its ball is a moment of fun that moves nothing in the world", () => {
    const sim = newSim();
    const world = sim.world;
    sim.interact("throwBall");
    expect(sim.world).toEqual(world);
    expect(sim.log[0]?.text).toBe("Pebble caught its ball");
  });

  it("knows when the pet's playing with its ball (so the HUD can say a throw must wait)", () => {
    // Out in the desert, far from a lake (by one, it'd rather go rowing).
    const sim = newSim({ fun: 5 }, STARTER_BIOMES.desert);
    sim.advance(1);
    expect(sim.state.lastDecision?.actionId).toBe("play");
    expect(isPlaying(sim.state)).toBe(true);
  });

  it("collects a Daily Digest, titled with the pet's name, each time the pet goes to sleep", () => {
    const sim = newSim({ energy: 30 });
    sim.setSpeed(300);
    sim.advance(30 * 12); // 30 hours of pet time at 300×
    expect(sim.digests.length).toBeGreaterThan(0);
    expect(sim.digests[0]?.title).toBe("Pebble's Daily Digest");
    expect(sim.digests[0]?.text).toMatch(/Pebble (ate|didn.t eat)/);
  });

  it("the same seed gives the same pet in two browsers", () => {
    const a = newSim();
    const b = newSim();
    a.setSpeed(60);
    b.setSpeed(60);
    a.advance(300);
    b.advance(300);
    expect(a.state).toEqual(b.state);
  });
});
