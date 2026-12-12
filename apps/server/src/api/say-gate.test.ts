import { describe, expect, it } from "vitest";
import { createSayGate } from "./say-gate.ts";

const DAY_MS = 24 * 3_600_000;
const NOW = 100 * DAY_MS + 3_600_000;

describe("the sentence builder's spam guard", () => {
  it("lets a visitor say so many sentences a day, then asks them to come back tomorrow", () => {
    const gate = createSayGate({ perVisitorPerDay: 3, logsPerDay: 100, maxTracked: 100 });
    const verdicts = [1, 2, 3, 4].map((n) => gate.check("a", `wish-${n.toString()}`, NOW));
    expect(verdicts.map((v) => v.allowed)).toEqual([true, true, true, false]);
    expect(gate.check("b", "wish-1", NOW).allowed).toBe(true);
    expect(gate.check("a", "wish-1", NOW + DAY_MS).allowed).toBe(true);
  });

  it("counts a visitor once per wish per day, however often they say it", () => {
    const gate = createSayGate({ perVisitorPerDay: 10, logsPerDay: 100, maxTracked: 100 });
    expect(gate.check("a", "snowman", NOW).counts).toBe(true);
    expect(gate.check("a", "snowman", NOW).counts).toBe(false);
    expect(gate.check("b", "snowman", NOW).counts).toBe(true);
    expect(gate.check("a", "snowman", NOW + DAY_MS).counts).toBe(true);
  });

  it("puts only so many sentences a day into the pet's log, from everyone together", () => {
    const gate = createSayGate({ perVisitorPerDay: 10, logsPerDay: 2, maxTracked: 100 });
    const logs = ["a", "b", "c"].map((visitor) => gate.check(visitor, "snowman", NOW).logs);
    expect(logs).toEqual([true, true, false]);
  });

  it("turns away new visitors once it's tracking as many as it can, rather than grow", () => {
    const gate = createSayGate({ perVisitorPerDay: 10, logsPerDay: 100, maxTracked: 2 });
    expect(gate.check("a", "x", NOW).allowed).toBe(true);
    expect(gate.check("b", "x", NOW).allowed).toBe(true);
    expect(gate.check("c", "x", NOW).allowed).toBe(false);
    // Those already known carry on.
    expect(gate.check("a", "y", NOW).allowed).toBe(true);
  });
});
