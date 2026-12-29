import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

/*
 * Simple models made of a few coloured shapes, merged into one mesh: one draw for the whole
 * thing. Each part is coloured by its vertices, so parts of different colours can share it.
 */

/** A part of a model: a shape, already placed, and its colour. */
export interface Part {
  readonly geometry: THREE.BufferGeometry;
  readonly colour: string;
}

/** A part coloured by its vertices, ready to merge with parts of other colours. */
export function painted(geometry: THREE.BufferGeometry, colour: string): THREE.BufferGeometry {
  const loose = geometry.index ? geometry.toNonIndexed() : geometry;
  const tint = new THREE.Color(colour);
  const count = loose.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
  loose.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  loose.deleteAttribute("uv");
  return loose;
}

export function mergedGeometry(parts: readonly Part[]) {
  return mergeGeometries(parts.map(({ geometry, colour }) => painted(geometry, colour)));
}

/** Parts merged into one mesh, coloured by their vertices. */
export function mergedMesh(parts: readonly Part[], roughness = 0.8): THREE.Mesh {
  return new THREE.Mesh(
    mergedGeometry(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness }),
  );
}
