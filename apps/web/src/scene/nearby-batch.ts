import type { Point } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { visibleIndices, type Placed } from "./horizon.ts";

/*
 * Lots of one thing (thousands of trees, say) drawn in one go, but only the ones you could
 * see. The planet is big; drawing every tree on it, most of them round the back, would be
 * slow. So the batch holds every copy's matrix, and `refresh` packs just the visible ones to
 * the front for the renderer: still one draw call, however many trees the planet has.
 */

export interface BatchItem extends Placed {
  /** Where and how the copy is drawn, in the planet's own coordinates. */
  readonly matrix: THREE.Matrix4;
  readonly colour: THREE.Color | null;
}

export interface NearbyBatch {
  readonly mesh: THREE.InstancedMesh;
  /** Draws only the copies that can be seen from `eye` (the camera, on the planet). */
  refresh(eye: Point): void;
}

/**
 * A batch of `items` drawn with one geometry and material. `maxDistance` drops small things
 * from far off (flowers needn't be drawn from high above). `tinted: false` ignores the items'
 * colours, for a part that's the same on every copy (a flower's stem, its petals tinted in
 * another batch over the same items).
 */
export function createNearbyBatch(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly BatchItem[],
  options: {
    readonly maxDistance?: number;
    readonly castShadow?: boolean;
    readonly tinted?: boolean;
  } = {},
): NearbyBatch {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = 0;
  // The batch decides what's drawn; Three.js's own check would use the bounds of every copy,
  // which on a planet is the whole planet.
  mesh.frustumCulled = false;
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = true;
  // Set a colour once, so the colour buffer exists before the first refresh.
  const white = new THREE.Color("#ffffff");
  if (options.tinted !== false && items.some((item) => item.colour)) mesh.setColorAt(0, white);

  return {
    mesh,
    refresh(eye) {
      const visible = visibleIndices(items, eye, options.maxDistance);
      visible.forEach((index, slot) => {
        const item = items[index];
        if (!item) return;
        mesh.setMatrixAt(slot, item.matrix);
        if (mesh.instanceColor) mesh.setColorAt(slot, item.colour ?? white);
      });
      mesh.count = visible.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
