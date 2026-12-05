import { createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { hasArt } from "./objects.ts";

describe("the art for the things the pet uses", () => {
  it("has a model for every object in the starter world, none left as a grey box", () => {
    const missing = createStarterWorld().objects.filter((o) => !hasArt(o));
    expect(missing.map((o) => o.id)).toEqual([]);
  });

  it("dresses every cottage's door the same way, by name", () => {
    expect(hasArt({ id: "cottage-99", name: "cottage" })).toBe(true);
    expect(hasArt({ id: "shed", name: "shed" })).toBe(false);
  });
});
