import { describe, expect, it } from "vitest";
import { parsePersonalityParam } from "./personality-param.ts";

describe("a personality from the address", () => {
  it("reads traits as in brain:sim, keeping them to -1…1", () => {
    expect(parsePersonalityParam("playful=0.5,lazy=-0.2,curious=3")).toEqual({
      playful: 0.5,
      lazy: -0.2,
      curious: 1,
    });
  });

  it("ignores what it doesn't know, and gives an average pet for nothing", () => {
    expect(parsePersonalityParam("grumpy=1,playful=lots")).toEqual({});
    expect(parsePersonalityParam(null)).toEqual({});
  });
});
