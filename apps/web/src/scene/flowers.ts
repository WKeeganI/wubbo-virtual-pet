import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

/*
 * A little flower: a stem with a leaf, five petals round a centre. There are thousands on the
 * planet, drawn in two batches that share their spots (biome-ground.ts): the green and gold
 * parts, which are the same on every flower, and the petals, tinted per flower. Kept to a few
 * dozen triangles each, about what the plain ball they replace had.
 */

/** How tall a flower stands, metres, to the middle of its head. */
export const FLOWER_HEIGHT = 0.24;
const PETALS = 5;
const PETAL_REACH = 0.1;
/** How much the petals curl up towards their tips, metres at the tip. */
const CUP = 0.07;

/** A part coloured by its vertices, so parts of different colours merge into one mesh. */
function painted(geometry: THREE.BufferGeometry, colour: string): THREE.BufferGeometry {
  const loose = geometry.index ? geometry.toNonIndexed() : geometry;
  const tint = new THREE.Color(colour);
  const count = loose.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
  loose.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  loose.deleteAttribute("uv");
  return loose;
}

/** The stem, a leaf and the centre of the head: the same on every flower. */
export function flowerStemGeometry(): THREE.BufferGeometry {
  // Open-ended: nobody sees the ends of a stem.
  const stem = new THREE.CylinderGeometry(0.008, 0.011, FLOWER_HEIGHT, 4, 1, true).translate(
    0,
    FLOWER_HEIGHT / 2,
    0,
  );
  // A flat leaf, a diamond off the side of the stem, tipped up a little.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.lineTo(0.045, 0.018);
  leafShape.lineTo(0.09, 0);
  leafShape.lineTo(0.045, -0.018);
  leafShape.lineTo(0, 0);
  const leaf = new THREE.ShapeGeometry(leafShape)
    .rotateX(-Math.PI / 2)
    .rotateZ(0.5)
    .translate(0.006, 0.07, 0);
  const centre = new THREE.OctahedronGeometry(0.022, 0)
    .scale(1, 0.7, 1)
    .translate(0, FLOWER_HEIGHT + 0.01, 0);
  const merged = mergeGeometries([
    painted(stem, "#4c8a3c"),
    painted(leaf, "#5a9e46"),
    painted(centre, "#e0a030"),
  ]);
  merged.computeVertexNormals();
  return merged;
}

/**
 * The petals: five rounded ones round the centre, curling up a little like a cup. White, so
 * each flower's own colour tints them.
 */
export function flowerPetalsGeometry(): THREE.BufferGeometry {
  const head = new THREE.Shape();
  for (let i = 0; i < PETALS; i++) {
    // Each petal a rounded tip between two notches near the middle.
    const at = (i / PETALS) * Math.PI * 2;
    const half = Math.PI / PETALS;
    const notch = (a: number) => [Math.cos(a) * 0.018, Math.sin(a) * 0.018] as const;
    const [nx, ny] = notch(at - half);
    if (i === 0) head.moveTo(nx, ny);
    else head.lineTo(nx, ny);
    head.quadraticCurveTo(
      Math.cos(at - half * 0.9) * PETAL_REACH * 1.25,
      Math.sin(at - half * 0.9) * PETAL_REACH * 1.25,
      Math.cos(at) * PETAL_REACH,
      Math.sin(at) * PETAL_REACH,
    );
    const [ex, ey] = notch(at + half);
    head.quadraticCurveTo(
      Math.cos(at + half * 0.9) * PETAL_REACH * 1.25,
      Math.sin(at + half * 0.9) * PETAL_REACH * 1.25,
      ex,
      ey,
    );
  }
  // Two segments a curve: round enough this small, and few triangles.
  const geometry = new THREE.ShapeGeometry(head, 2).rotateX(-Math.PI / 2);
  // Curl the petals up towards their tips.
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const out = Math.hypot(position.getX(i), position.getZ(i)) / PETAL_REACH;
    position.setY(i, CUP * out * out);
  }
  geometry.translate(0, FLOWER_HEIGHT, 0);
  geometry.deleteAttribute("uv");
  geometry.computeVertexNormals();
  return geometry;
}

/** How many triangles a geometry draws. */
export function triangles(geometry: THREE.BufferGeometry): number {
  return (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
}
