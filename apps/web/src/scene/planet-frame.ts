import { cross, directionAt, frameAt, normalise, type Point } from "@wubbo/brain";
import * as THREE from "three/webgpu";

/*
 * Standing things on the planet. Everything is still modelled as if on flat ground (y up,
 * its front towards +z, as in the old flat garden) and then stood on the planet at a point:
 * its "up" becomes the ground's up there, and its front faces a compass bearing.
 */

/** A planet point (or direction) as a Three.js vector. */
export function toVector(p: Point, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(p.x, p.y, p.z);
}

const basis = new THREE.Matrix4();
const xAxis = new THREE.Vector3();
const yAxis = new THREE.Vector3();
const zAxis = new THREE.Vector3();

/** The turn that stands something upright on `up` with its front (+z) towards `forward`. */
export function orient(up: Point, forward: Point, out = new THREE.Quaternion()): THREE.Quaternion {
  // For a right-handed frame, the model's +x is up × forward (east, for a front facing south).
  const side = normalise(cross(up, forward));
  basis.makeBasis(toVector(side, xAxis), toVector(up, yAxis), toVector(forward, zAxis));
  return out.setFromRotationMatrix(basis);
}

/**
 * The turn that stands something at `at` with its front facing `facing` (a compass bearing;
 * south by default, the way the flat garden's models faced).
 */
export function standOn(
  at: Point,
  facing = Math.PI,
  out = new THREE.Quaternion(),
): THREE.Quaternion {
  return orient(frameAt(at).up, directionAt(at, facing), out);
}

const position = new THREE.Vector3();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);

/**
 * The matrix that stands a flat-ground model on the planet at `at`, front facing `facing`,
 * raised `lift` metres off the ground. Multiply a model's own (local) matrix onto it.
 */
export function groundMatrix(
  at: Point,
  facing = Math.PI,
  lift = 0,
  out = new THREE.Matrix4(),
): THREE.Matrix4 {
  const up = frameAt(at).up;
  toVector(at, position).addScaledVector(toVector(up, yAxis), lift);
  return out.compose(position, standOn(at, facing, turn), one);
}
