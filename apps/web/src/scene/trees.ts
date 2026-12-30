import * as THREE from "three/webgpu";
import { mergedGeometry, type Part } from "./paint.ts";

/** Forest crowns use fractions of the tree's height. Keep the understory open for walkers. */
export function broadleafCrown() {
  const tuft = (x: number, y: number, z: number, size: number, colour: string): Part => ({
    geometry: new THREE.IcosahedronGeometry(size)
      .scale(1, 0.89, 1)
      .rotateY(x * 9)
      .translate(x, y, z),
    colour,
  });
  return mergedGeometry([
    tuft(0, 0.61, 0, 0.25, "#367d55"),
    tuft(-0.16, 0.65, 0.07, 0.21, "#57ac54"),
    tuft(0.07, 0.63, 0.16, 0.19, "#439659"),
    tuft(0.16, 0.71, -0.04, 0.2, "#7cbd4a"),
    tuft(-0.06, 0.72, -0.16, 0.19, "#55a94e"),
    tuft(-0.03, 0.82, 0.02, 0.235, "#95cd54"),
  ]);
}

/** Stagger the tips of the boughs. The snow sits a little higher on the same folds. */
export function pineCrown(snowy: boolean) {
  const parts: Part[] = [];
  function layer(radius: number, base: number, tip: number, turn: number, colour: string) {
    const cone = new THREE.ConeGeometry(radius, tip - base, 14);
    const points = cone.getAttribute("position");
    // Change both copies of each rim vertex (side and underside), including the seam.
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i);
      const z = points.getZ(i);
      if (Math.hypot(x, z) < radius / 2) continue;
      if (Math.cos(7 * Math.atan2(x, z)) < 0)
        points.setXYZ(i, x * 0.82, points.getY(i) + 0.035, z * 0.82);
    }
    cone.computeVertexNormals();
    parts.push({ geometry: cone.rotateY(turn).translate(0, (base + tip) / 2, 0), colour });
  }
  function tier(radius: number, base: number, tip: number, turn: number, colour: string) {
    layer(radius, base, snowy ? tip - 0.035 : tip, turn, colour);
    if (snowy) layer(radius * 0.96, base + 0.055, tip, turn, "#edf8ff");
  }
  tier(0.28, snowy ? 0.23 : 0.34, 0.71, 0, "#235d50");
  tier(0.23, 0.49, 0.86, 0.45, "#30805e");
  tier(0.16, 0.68, 1, 0.17, "#55a967");
  return mergedGeometry(parts);
}

/** A frond has a raised spine and two folded blades. The outer ones bend down at the tip. */
function frond(outer: boolean) {
  const vertices: number[] = [];
  for (const side of [-1, 1]) {
    // Each stop along the spine has a matching point on the edge of the blade.
    const root = [0, 0, 0];
    const spine = [0.7, 0.46, 0];
    const bend = [1.45, 0.48, 0];
    const left = [0.55, 0.26, side * 0.36];
    const right = [1.42, 0.24, side * 0.5];
    const tip = [2.24, outer ? -0.52 : 0.06, 0];
    const face = (a: number[], b: number[], c: number[]) => {
      if (side > 0) vertices.push(...a, ...b, ...c);
      else vertices.push(...a, ...c, ...b);
    };
    face(root, left, spine);
    face(spine, left, right);
    face(spine, right, bend);
    face(bend, right, tip);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** In metres, relative to the tip of a leaning trunk. */
export function palmCrown() {
  const parts: Part[] = [];
  for (const outer of [true, false]) {
    const count = outer ? 7 : 5;
    const [light, dark] = outer
      ? (["#47ab57", "#299359"] as const)
      : (["#9acd47", "#73c746"] as const);
    for (let i = 0; i < count; i++) {
      const blade = frond(outer);
      if (!outer) blade.scale(0.74, 1, 0.85).rotateZ(0.48);
      blade.rotateY((i / count) * 2 * Math.PI + (outer ? 0 : 0.37));
      parts.push({ geometry: blade, colour: i % 2 ? dark : light });
    }
  }
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.IcosahedronGeometry(0.2).scale(1, 1.2, 1).translate(0.24, -0.08, 0);
    parts.push({ geometry: nut.rotateY((i * 2 * Math.PI) / 3), colour: "#ae6734" });
  }
  return mergedGeometry(parts);
}

export function palmLeaves() {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    flatShading: true,
    side: THREE.DoubleSide,
  });
}
