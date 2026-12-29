import * as THREE from "three/webgpu";
import type { Part } from "./paint.ts";

/** A soft oval in the blob's local frame, front facing +z. */
export function oval(
  colour: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  angle = 0,
): Part {
  return {
    colour,
    geometry: new THREE.SphereGeometry(1, 16, 12).scale(w, h, d).rotateZ(angle).translate(x, y, z),
  };
}

export function star(x: number, y: number, z: number, r: number): Part {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const length = i % 2 === 0 ? r : 0.49 * r;
    const px = Math.sin(a) * length;
    const py = Math.cos(a) * length;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  return {
    colour: "#ffe888",
    geometry: new THREE.ExtrudeGeometry(shape, {
      depth: r * 0.16,
      bevelThickness: r * 0.09,
      bevelSize: r * 0.07,
      bevelSegments: 3,
    }).translate(x, y, z),
  };
}
