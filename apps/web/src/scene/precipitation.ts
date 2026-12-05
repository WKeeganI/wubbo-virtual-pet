import type { Falling } from "@wubbo/brain";
import * as THREE from "three/webgpu";

/*
 * Rain or snow falling around you: thin streaks or tumbling flakes in a box of air round the
 * camera, wrapped round as they fall out of it, so there always seems to be weather all the
 * way to the horizon. Both batches are always in the scene, just drawn fewer or more by how
 * hard it's falling (adding and removing things would make the renderer rebuild).
 */

export interface Precipitation {
  /** Lets it fall for a frame of `dt` seconds round `eye` (in the scene): `falling` at `intensity`. */
  update(eye: THREE.Vector3, falling: Falling, intensity: number, dt: number): void;
}

/** The box of air round you that the weather falls in: half its width and its height, metres. */
const HALF_WIDTH = 16;
const HEIGHT = 18;
const MAX_DROPS = 1100;
const MAX_FLAKES = 1500;
/** No drop or flake comes closer to your eye than this, metres. */
const NEAR = 1.5;

/** Where each drop or flake is in the box, as offsets from its corner (0 to 1). */
interface Particle {
  x: number;
  y: number;
  z: number;
  /** A little sideways sway (snow), radians of phase. */
  sway: number;
}

function particles(count: number): Particle[] {
  // Spread evenly without the RNG: the look needn't repeat, only be even.
  return Array.from({ length: count }, (_, i) => ({
    x: (i * 0.618034) % 1,
    y: (i * 0.754877) % 1,
    z: (i * 0.56984) % 1,
    sway: i * 2.39996,
  }));
}

export function createPrecipitation(scene: THREE.Scene): Precipitation {
  const rain = new THREE.InstancedMesh(
    // Thick and bright enough to read against a grey sky at a glance: real streaks are thinner,
    // but on a small canvas a hair-thin line vanishes.
    new THREE.BoxGeometry(0.025, 0.8, 0.025),
    new THREE.MeshBasicMaterial({ color: "#eef5fb", transparent: true, opacity: 0.8 }),
    MAX_DROPS,
  );
  const snow = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.075, 0),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    MAX_FLAKES,
  );
  for (const mesh of [rain, snow]) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const drops = particles(MAX_DROPS);
  const flakes = particles(MAX_FLAKES);
  const matrix = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  let time = 0;

  /** Moves particles down (and sways flakes), wrapping round, and draws `count` of them. */
  function fall(
    mesh: THREE.InstancedMesh,
    list: Particle[],
    count: number,
    speed: number,
    eye: THREE.Vector3,
    dt: number,
  ) {
    mesh.count = count;
    for (let i = 0; i < count; i++) {
      const p = list[i];
      if (!p) continue;
      p.y = (((p.y - (speed * dt) / HEIGHT) % 1) + 1) % 1;
      const sway = speed < 3 ? Math.sin(time * 1.3 + p.sway) * 0.4 : 0;
      const dx = (p.x * 2 - 1) * HALF_WIDTH + sway;
      const dy = p.y * HEIGHT - HEIGHT * 0.4;
      const dz = (p.z * 2 - 1) * HALF_WIDTH + sway * 0.5;
      if (dx * dx + dy * dy + dz * dz < NEAR * NEAR) {
        // Right by your eye a flake fills the screen: leave a little clear air round you.
        mesh.setMatrixAt(i, hidden);
        continue;
      }
      matrix.makeTranslation(eye.x + dx, eye.y + dy, eye.z + dz);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  return {
    update(eye, falling, intensity, dt) {
      time += dt;
      const strength = Math.min(1, Math.max(0, intensity));
      fall(rain, drops, falling === "rain" ? Math.round(MAX_DROPS * strength) : 0, 14, eye, dt);
      fall(snow, flakes, falling === "snow" ? Math.round(MAX_FLAKES * strength) : 0, 1.6, eye, dt);
    },
  };
}
