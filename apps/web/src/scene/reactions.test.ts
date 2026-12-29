import { distance, HOME, offset } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import {
  ballFlight,
  HEARTS,
  heartAt,
  REACTION_SECONDS,
  reactionPose,
  snackAt,
  type Reaction,
} from "./reactions.ts";

const KINDS: Reaction[] = ["feed", "pat", "throw", "discover"];

describe("reactions to visitors", () => {
  it.each(KINDS)("a %s reaction plays for its time, then hands back to the usual pose", (kind) => {
    expect(reactionPose(kind, 0)).not.toBeNull();
    expect(reactionPose(kind, REACTION_SECONDS[kind] - 0.01)).not.toBeNull();
    expect(reactionPose(kind, REACTION_SECONDS[kind])).toBeNull();
  });

  it("a patted pet squishes down under the hand, closes its eyes and blushes", () => {
    const pressed = reactionPose("pat", 0.22);
    expect(pressed?.squash).toBeLessThan(0.8);
    expect(pressed?.eyesOpen).toBeLessThan(0.3);
    expect(pressed?.blush).toBe(1);
  });

  it("a patted pet's blush fades before the reaction ends", () => {
    expect(reactionPose("pat", REACTION_SECONDS.pat - 0.01)?.blush).toBeLessThan(0.1);
  });

  it("the snack falls to the ground, then gets eaten up", () => {
    const start = snackAt(0);
    const landed = snackAt(0.5);
    const halfEaten = snackAt(1);
    expect(start?.height).toBeGreaterThan(2);
    expect(landed?.height).toBeCloseTo(0.12);
    expect(halfEaten?.scale).toBeCloseTo(0.5);
    expect(snackAt(1.5)).toBeNull();
  });

  it("hearts float up one after another and fade out", () => {
    expect(heartAt(0, 0.1)).not.toBeNull();
    expect(heartAt(HEARTS - 1, 0.1)).toBeNull(); // not risen yet
    const early = heartAt(0, 0.3);
    const late = heartAt(0, 1.0);
    expect(late?.rise).toBeGreaterThan(early?.rise ?? Infinity);
    expect(late?.opacity).toBeLessThan(early?.opacity ?? 0);
    expect(heartAt(0, 1.3)).toBeNull();
  });
});

describe("a thrown ball", () => {
  const from = HOME;
  const to = offset(HOME, 10, 0);

  it("leaves from where it was and lands where it was thrown", () => {
    expect(ballFlight(from, to, 0)).toEqual({ position: from, height: 0 });
    const flight = 0.5 + 10 * 0.035;
    expect(ballFlight(from, to, flight)?.position).toEqual(to);
  });

  it("flies in an arc, highest halfway", () => {
    const flight = 0.5 + 10 * 0.035;
    const mid = ballFlight(from, to, flight / 2);
    const quarter = ballFlight(from, to, flight / 4);
    expect(mid?.height).toBeGreaterThan(quarter?.height ?? Infinity);
    expect(distance(from, mid?.position ?? from)).toBeCloseTo(5);
  });

  it("bounces where it lands, then comes to rest", () => {
    const flight = 0.5 + 10 * 0.035;
    const bounce = ballFlight(from, to, flight + 0.175);
    expect(bounce?.position).toEqual(to);
    expect(bounce?.height).toBeGreaterThan(0.3);
    expect(ballFlight(from, to, flight + 1)).toBeNull();
  });
});
