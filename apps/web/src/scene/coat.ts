import {
  diffuseColor,
  dot,
  materialColor,
  mix,
  normalViewGeometry,
  normalWorldGeometry,
  positionViewDirection,
  smoothstep,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";

/** Soft bands of colour on the coat, drawn in the same pass as the garden's lighting. */
export function coatMaterial(vertexColors = false) {
  const coat = new THREE.MeshStandardNodeMaterial({ vertexColors, roughness: 0.8 });

  // These TSL expressions run on the GPU. World up follows the ground under the visitor,
  // so the bright cap stays on top as the viewer orbits, even when an arm swings.
  const up = normalWorldGeometry.y;
  const middle = smoothstep(-0.36, -0.25, up);
  const cap = smoothstep(0.48, 0.58, up);
  const pigment = mix(vec3(0.68, 0.7, 0.9), vec3(1), middle).add(vec3(0.18, 0.13, 0.055).mul(cap));

  // At a grazing angle, shade the outer edge and leave a fine bright stripe just inside.
  const facing = dot(normalViewGeometry, positionViewDirection);
  const edge = smoothstep(0.1, 0.28, facing);
  const rim = edge.mul(smoothstep(0.31, 0.5, facing).oneMinus()).mul(smoothstep(-0.7, 0.4, up));
  coat.colorNode = materialColor.rgb.mul(pigment).mul(edge.mul(0.68).add(0.32));

  // Keep some of the coat colour under moonlight. diffuseColor includes painted accessories.
  const fill = vertexColors ? 0.14 : 0.21;
  coat.emissiveNode = diffuseColor.rgb.mul(fill).add(vec3(0.13, 0.16, 0.21).mul(rim));
  return coat;
}
