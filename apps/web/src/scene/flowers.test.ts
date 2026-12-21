import type * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { FLOWER_HEIGHT, flowerPetalsGeometry, flowerStemGeometry, triangles } from "./flowers.ts";

describe("the flowers", () => {
  const stem = flowerStemGeometry();
  const petals = flowerPetalsGeometry();
  const boundsOf = (geometry: THREE.BufferGeometry) => {
    geometry.computeBoundingBox();
    if (!geometry.boundingBox) throw new Error("no bounds");
    return geometry.boundingBox;
  };

  it("stays cheap: a few dozen triangles a flower, there are thousands", () => {
    expect(triangles(stem) + triangles(petals)).toBeLessThan(80);
  });

  it("stands on the ground, its petals up at the top of the stem", () => {
    expect(boundsOf(stem).min.y).toBeCloseTo(0, 3);
    const head = boundsOf(petals);
    expect(head.min.y).toBeGreaterThanOrEqual(FLOWER_HEIGHT - 0.001);
    expect(head.max.y).toBeLessThan(FLOWER_HEIGHT + 0.1);
  });

  it("has petals all round, wider than the stem's leaf", () => {
    const head = boundsOf(petals);
    expect(head.max.x - head.min.x).toBeGreaterThan(0.12);
    expect(head.max.z - head.min.z).toBeGreaterThan(0.12);
  });

  it("paints the stem by its vertices and leaves the petals white, for each flower's tint", () => {
    expect(stem.getAttribute("color")).toBeDefined();
    expect(petals.getAttribute("color")).toBeUndefined();
  });
});
