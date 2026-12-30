import { createStarterWorld } from "@wubbo/brain";
import { BufferGeometry, Mesh, type Object3D, Raycaster, Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { PLAYER } from "../player/movement.ts";
import { buildingsOf } from "./buildings.ts";
import { triangles } from "./flowers.ts";
import { createScenery, windowMaterial } from "./scenery.ts";

// The type predicate tells TypeScript which mesh attributes are safe after the runtime check.
function isMesh(part: Object3D | undefined): part is Mesh {
  return part instanceof Mesh && part.geometry instanceof BufferGeometry;
}

const world = createStarterWorld();
const scenery = createScenery(world);
scenery.group.updateMatrixWorld(true);
const cottages = buildingsOf(world)
  .filter((layout) => layout.kind.startsWith("cottage-"))
  .map((layout) => {
    const building = scenery.buildings.find(({ at }) => at === layout.at);
    if (!building) throw new Error("Missing cottage");
    return { layout, ...building };
  });

describe("town cottages", () => {
  it("keeps the glass and painted woodwork in two draws per cottage", () => {
    expect(cottages.length).toBeGreaterThan(1);
    for (const { object } of cottages) {
      expect(object.children).toHaveLength(2);
      let faces = 0;
      for (const child of object.children) {
        if (!isMesh(child)) {
          throw new Error("Expected a baked mesh");
        }
        faces += triangles(child.geometry);
        expect(child.geometry.groups).toHaveLength(0);
        expect(child.geometry.hasAttribute("color")).toBe(child.material !== windowMaterial);
      }
      expect(faces).toBeLessThan(2500);
    }
  });

  it("leaves the entire entrance clear from the mat to the inside, with solid walls beside it", () => {
    for (const { layout, object } of cottages) {
      const through = (x: number, y: number) => {
        const start = new Vector3(x, y, layout.depth / 2 + 1.6).applyMatrix4(object.matrixWorld);
        const inward = new Vector3(0, 0, -1).transformDirection(object.matrixWorld);
        return new Raycaster(start, inward, 0, 2.8).intersectObject(object).length;
      };
      const edge = layout.doorway / 2;
      for (const x of [-edge + 0.01, 0, edge - 0.01]) {
        for (const y of [0.2, 0.9, PLAYER.eyeHeight, 1.8]) expect(through(x, y)).toBe(0);
      }
      for (const x of [-edge - 0.3, edge + 0.3])
        expect(through(x, PLAYER.eyeHeight)).toBeGreaterThan(0);
    }
  });

  it("keeps planters inside the walker's clearance and chimneys inside the horizon bounds", () => {
    for (const { layout, object, height, reach } of cottages) {
      const solid = object.children[0];
      if (!isMesh(solid)) throw new Error("Missing walls");
      const points = solid.geometry.getAttribute("position");
      let widest = 0;
      let top = 0;
      let radius = 0;
      for (let i = 0; i < points.count; i++) {
        widest = Math.max(widest, Math.abs(points.getX(i)));
        top = Math.max(top, points.getY(i));
        radius = Math.max(radius, Math.hypot(points.getX(i), points.getZ(i)));
      }
      expect(widest).toBeLessThan(layout.width / 2 + PLAYER.radius);
      expect(top).toBeLessThanOrEqual(height);
      expect(radius).toBeLessThanOrEqual(reach + 0.001);
    }
  });

  it("lights the same panes at dusk and restores their daylight colour in the morning", () => {
    scenery.setNight(0);
    const day = windowMaterial.color.clone();
    for (const { object } of cottages) {
      expect(object.children.some((part) => isMesh(part) && part.material === windowMaterial)).toBe(
        true,
      );
    }
    scenery.setNight(1);
    expect(windowMaterial.emissiveIntensity).toBeGreaterThan(0);
    expect(windowMaterial.color.r).toBeGreaterThan(day.r);
    scenery.setNight(0);
    expect(windowMaterial.emissiveIntensity).toBe(0);
    expect(windowMaterial.color).toEqual(day);
  });
});
