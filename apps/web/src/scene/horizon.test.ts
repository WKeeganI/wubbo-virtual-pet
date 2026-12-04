import { pointAt } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { overHorizon, visibleIndices } from "./horizon.ts";

const R = 20;
const top = pointAt(R, Math.PI / 2, 0);
/** An eye `height` metres above the top of the planet. */
const above = (height: number) => ({ x: 0, y: R + height, z: 0 });
/** A spot `degrees` round the planet from the top. */
const round = (degrees: number) => pointAt(R, Math.PI / 2 - (degrees * Math.PI) / 180, 0);

describe("what's over the horizon", () => {
  it("you see what's near you, and not what's round the far side", () => {
    expect(overHorizon(above(15), top, 0, 0)).toBe(true);
    expect(overHorizon(above(15), round(180), 5, 2)).toBe(false);
  });

  it("from higher up you see further round", () => {
    const spot = round(55);
    expect(overHorizon(above(3), spot, 0, 0)).toBe(false);
    expect(overHorizon(above(40), spot, 0, 0)).toBe(true);
  });

  it("something tall pokes up over the horizon when its foot is hidden", () => {
    const eye = above(1.5);
    const justPast = round(30);
    expect(overHorizon(eye, justPast, 0, 0)).toBe(false);
    expect(overHorizon(eye, justPast, 6, 0)).toBe(true);
  });

  it("a wide thing shows while its near edge is over the horizon", () => {
    const eye = above(1.5);
    const spot = round(25);
    expect(overHorizon(eye, spot, 0, 0)).toBe(false);
    expect(overHorizon(eye, spot, 0, 5)).toBe(true);
  });
});

describe("picking what to draw", () => {
  const near = { at: round(5), height: 1, reach: 0.5 };
  const behind = { at: round(170), height: 6, reach: 1 };
  const farOff = { at: round(40), height: 0.2, reach: 0.1 };

  it("keeps what's over the horizon and drops what's round the back", () => {
    expect(visibleIndices([near, behind], above(15))).toEqual([0]);
  });

  it("drops small things beyond a distance, even in view", () => {
    // From 40 m up, the near one is about 40 m away and the far one about 46 m.
    expect(visibleIndices([near, farOff], above(40), 43)).toEqual([0]);
    expect(visibleIndices([near, farOff], above(40))).toEqual([0, 1]);
  });
});
