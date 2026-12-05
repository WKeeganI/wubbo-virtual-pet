import { createRng, normalise, weatherAt, type Point, type World } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { groundMatrix } from "./planet-frame.ts";

/*
 * Clouds over the whole planet: a few dozen soft low-poly clouds, each a handful of puffs,
 * drifting slowly east high above the ground. Each one shows, thins or greys with the weather
 * where it is just then, so they gather where it's stormy and clear over the desert. One
 * batch (one draw call) for every puff on the planet; seen from space they wrap the globe.
 */

export interface Clouds {
  readonly mesh: THREE.InstancedMesh;
  /** Moves and recolours the clouds for the pet's clock (cheap: call it now and then). */
  update(nowMs: number): void;
}

const CLOUD_COUNT = 90;
const PUFFS_PER_CLOUD = 4;
/** How high above the ground the clouds float, metres. */
const ALTITUDE = 34;
/** How fast they drift east, radians of longitude a second of the pet's clock. */
const DRIFT = 0.00015;

interface Cloud {
  /** Where it starts, as a direction from the planet's centre. */
  readonly home: Point;
  /** How cloudy it must be for this one to show (some show first, some only in a storm). */
  readonly threshold: number;
  readonly puffs: readonly { x: number; y: number; z: number; size: number }[];
}

export function createClouds(world: World): Clouds {
  const rng = createRng(4242);
  const clouds: Cloud[] = Array.from({ length: CLOUD_COUNT }, () => {
    // Evenly over the sphere: a random height and angle round the axis.
    const y = rng.next() * 2 - 1;
    const angle = rng.next() * Math.PI * 2;
    const across = Math.sqrt(1 - y * y);
    return {
      home: { x: Math.cos(angle) * across, y, z: Math.sin(angle) * across },
      threshold: 0.15 + rng.next() * 0.75,
      puffs: Array.from({ length: PUFFS_PER_CLOUD }, (_, i) => ({
        x: (i - 1.5) * 3 + (rng.next() - 0.5) * 2,
        y: rng.next() * 1.5,
        z: (rng.next() - 0.5) * 3,
        size: 2.2 + rng.next() * 2,
      })),
    };
  });

  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, flatShading: true }),
    CLOUD_COUNT * PUFFS_PER_CLOUD,
  );
  // Positions are spread over the whole planet: the batch is always drawn, as one call.
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.setColorAt(0, new THREE.Color("#ffffff"));

  const local = new THREE.Matrix4();
  const place = new THREE.Matrix4();
  const colour = new THREE.Color();
  const white = new THREE.Color("#ffffff");
  const storm = new THREE.Color("#7d8794");
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  return {
    mesh,
    update(nowMs) {
      const turn = (nowMs / 1000) * DRIFT;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      clouds.forEach((cloud, c) => {
        // Drift east: turn its home round the planet's axis.
        const direction = normalise({
          x: cloud.home.x * cos - cloud.home.z * sin,
          y: cloud.home.y,
          z: cloud.home.x * sin + cloud.home.z * cos,
        });
        const ground = {
          x: direction.x * world.radius,
          y: direction.y * world.radius,
          z: direction.z * world.radius,
        };
        const sky = weatherAt(world, ground, nowMs);
        const showing = sky.clouds > cloud.threshold;
        // Fuller and greyer the stormier it is.
        const fullness = showing ? Math.min(1, (sky.clouds - cloud.threshold) * 3 + 0.4) : 0;
        colour.copy(white).lerp(storm, sky.falling === "none" ? sky.clouds * 0.3 : 0.75);
        groundMatrix(ground, c, ALTITUDE, place);
        cloud.puffs.forEach((puff, p) => {
          const index = c * PUFFS_PER_CLOUD + p;
          if (fullness <= 0) {
            mesh.setMatrixAt(index, hidden);
            return;
          }
          const size = puff.size * fullness;
          local.makeScale(size, size * 0.6, size).setPosition(puff.x, puff.y, puff.z);
          mesh.setMatrixAt(index, local.premultiply(place));
          mesh.setColorAt(index, colour);
        });
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
