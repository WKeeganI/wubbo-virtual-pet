import { createStarterWorld } from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { createBird, hasArt } from "./objects.ts";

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

/**
 * A mesh with its usual types. (`instanceof THREE.Mesh` alone narrows to a mesh of `any`
 * geometry, as Mesh is generic; a type guard, `x is T`, says what it narrows to.)
 */
const isMesh = (object: THREE.Object3D | undefined): object is THREE.Mesh =>
  object instanceof THREE.Mesh;

describe("the birds in the bird trees", () => {
  const bird = createBird("#4f8ef7");
  const bounds = (name: string) => {
    const part = bird.getObjectByName(name);
    if (!isMesh(part)) throw new Error(`no ${name}`);
    part.geometry.computeBoundingBox();
    const box = part.geometry.boundingBox;
    if (!box) throw new Error(`no bounds for ${name}`);
    return box;
  };

  it("is two meshes, a body and a pair of wings, so each bird is two draws", () => {
    const meshes: THREE.Mesh[] = [];
    bird.traverse((child) => {
      if (isMesh(child)) meshes.push(child);
    });
    expect(meshes.map((m) => m.name).sort()).toEqual(["body", "wings"]);
  });

  it("has its beak at the front (+z), the way the scene flies it", () => {
    const body = bird.getObjectByName("body");
    if (!isMesh(body)) throw new Error("no body");
    const position = body.geometry.getAttribute("position");
    const colour = body.geometry.getAttribute("color");
    let front = 0;
    for (let i = 1; i < position.count; i++) {
      if (position.getZ(i) > position.getZ(front)) front = i;
    }
    // The front-most point is the orange beak's tip.
    const beak = new THREE.Color("#f4a259");
    expect(colour.getX(front)).toBeCloseTo(beak.r);
    expect(colour.getY(front)).toBeCloseTo(beak.g);
  });

  it("spreads its wings either side, tips up, so flipping them flaps", () => {
    const wings = bounds("wings");
    expect(wings.min.x).toBeLessThan(-0.15);
    expect(wings.max.x).toBeGreaterThan(0.15);
    expect(wings.max.y).toBeGreaterThan(0.05);
  });
});
