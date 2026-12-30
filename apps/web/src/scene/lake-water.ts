import { travel, type Lake, type Point } from "@wubbo/brain";
import { abs, color, float, length, mix, positionView, sin, smoothstep, time, uv } from "three/tsl";
import * as THREE from "three/webgpu";

/** Metres above the ground, shared with the boat. */
export const WATERLINE = 0.12;

/** Paint the waves in the water's own pass. Keep the surface at the rowboat's waterline. */
function lakeMaterial(reach: number) {
  const water = new THREE.MeshStandardNodeMaterial({
    roughness: 0.38,
    transparent: true,
    opacity: 0.92,
  });
  const { x, y } = uv();
  const shore = float(reach).sub(length(uv()));
  const swell = sin(x.mul(1.6).add(y).add(time.mul(0.8)));
  const wash = sin(y.mul(2.7).sub(x).sub(time.mul(1.1)));
  const depth = shore.add(swell.mul(0.26)).add(wash.mul(0.15));
  const shallows = mix(color(0x91ebcf), color(0x20bfbd), smoothstep(0, 2.6, depth));
  const blue = mix(shallows, color(0x1979bc), smoothstep(2, 9, depth));

  // A curling line of foam runs around the shore. Short glints break up in the open water.
  const foam = smoothstep(0.04, 0.15, abs(depth.sub(0.48))).oneMinus();
  const crest = sin(y.mul(8).add(swell.mul(0.95)).sub(time.mul(1.6)));
  const flicker = sin(x.mul(4.8).add(wash.mul(2)).add(time.mul(0.65)));
  const glint = smoothstep(0.87, 0.995, crest)
    .mul(smoothstep(0.25, 0.95, flicker))
    .mul(wash.mul(0.4).add(0.6));
  const nearby = smoothstep(12, 32, length(positionView)).oneMinus();
  const light = foam.mul(0.8).max(glint.mul(nearby).mul(0.55));
  water.colorNode = mix(blue, color(0xe0fff6), light);
  water.emissiveNode = water.colorNode.mul(0.09);
  return water;
}

/**
 * The lake's surface: a curved sheet just above the ground (a flat disc would sink into the
 * planet at its middle), a little wider than the water the pet walks round, so the jagged
 * lake bed doesn't show at the shore.
 */
export function lakeWater(lake: Lake) {
  const rings = 10;
  const around = 64;
  const reach = lake.radius + 0.6;
  const positions: number[] = [];
  const coordinates: number[] = [];
  const indices: number[] = [];
  const surface = (p: Point) => {
    const scale = 1 + WATERLINE / Math.hypot(p.x, p.y, p.z);
    positions.push(p.x * scale, p.y * scale, p.z * scale);
  };
  // Local coordinates in metres stay put as the planet turns, with no seam at north.
  surface(lake.at);
  coordinates.push(0, 0);
  for (let r = 1; r <= rings; r++) {
    const metres = (r / rings) * reach;
    for (let a = 0; a < around; a++) {
      const bearing = (a / around) * Math.PI * 2;
      surface(travel(lake.at, bearing, metres));
      coordinates.push(metres * Math.sin(bearing), metres * Math.cos(bearing));
    }
  }
  const ring = (r: number, a: number) => (r === 0 ? 0 : 1 + (r - 1) * around + (a % around));
  for (let a = 0; a < around; a++) indices.push(0, ring(1, a + 1), ring(1, a));
  for (let r = 1; r < rings; r++) {
    for (let a = 0; a < around; a++) {
      indices.push(ring(r, a), ring(r, a + 1), ring(r + 1, a));
      indices.push(ring(r, a + 1), ring(r + 1, a + 1), ring(r + 1, a));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coordinates, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const water = new THREE.Mesh(geometry, lakeMaterial(reach));
  water.receiveShadow = true;
  return water;
}
