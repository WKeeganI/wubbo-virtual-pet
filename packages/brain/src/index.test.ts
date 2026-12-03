import { describe, expect, it } from "vitest";
import { NEED_NAMES } from "./index.ts";

describe("needs", () => {
  it("a pet has five needs: hunger, energy, fun, social and hygiene", () => {
    expect(NEED_NAMES).toEqual(["hunger", "energy", "fun", "social", "hygiene"]);
  });
});
