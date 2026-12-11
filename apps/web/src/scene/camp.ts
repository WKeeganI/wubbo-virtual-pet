import { frameAt, type PetState, type Point } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { campfireStrength } from "./outings.ts";
import { orient, toVector } from "./planet-frame.ts";

/*
 * The pet's camp for the night, wherever it beds down: a sleeping bag under it and a little
 * fire in front that burns down to embers by morning. Shown only while it's camping out.
 *
 * The fire's light is always in the scene, just at zero brightness when there's no camp:
 * adding or removing a light makes the renderer rebuild its shaders, a stutter every evening.
 */

export interface Camp {
  readonly group: THREE.Group;
  /** Puts the camp under the pet at `at`, facing `facing` (along the ground), if it's camping. */
  update(state: PetState, at: Point, facing: Point, t: number): void;
}

/** Where the fire is, in front of the pet, metres. */
const FIRE_AHEAD = 1.4;

export function createCamp(): Camp {
  const group = new THREE.Group();
  group.visible = false;
  const material = (color: string, roughness = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness });

  // The sleeping bag, a little longer behind the pet than in front, and a pillow.
  const bag = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), material("#e07a3f"));
  bag.scale.set(0.7, 0.14, 1.05);
  bag.position.set(0, 0.07, -0.25);
  const pillow = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), material("#f7f0d9"));
  pillow.scale.set(0.4, 0.1, 0.22);
  pillow.position.set(0, 0.14, -1.05);

  // The fire: a ring of stones, crossed logs and flickering flames.
  const fire = new THREE.Group();
  fire.position.set(0, 0, FIRE_AHEAD);
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), material("#8b9096"), 8);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 0.38, 0.05, Math.sin(angle) * 0.38);
    dummy.scale.setScalar(0.09 + (i % 3) * 0.02);
    dummy.updateMatrix();
    stones.setMatrixAt(i, dummy.matrix);
  }
  fire.add(stones);
  for (const turn of [0, Math.PI / 3, -Math.PI / 3]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), material("#6b4a32"));
    log.rotation.set(Math.PI / 2, turn, 0, "YXZ");
    log.position.y = 0.06;
    fire.add(log);
  }
  const flameMaterial = new THREE.MeshStandardMaterial({
    color: "#ffb347",
    emissive: "#ff7a1a",
    emissiveIntensity: 2,
    roughness: 0.6,
  });
  const flames = [0, 1, 2].map((i) => {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12 - i * 0.025, 0.45, 6), flameMaterial);
    flame.position.set((i - 1) * 0.08, 0.25, (i % 2) * 0.05);
    fire.add(flame);
    return flame;
  });
  // One warm light, no shadows: cheap.
  const light = new THREE.PointLight("#ffa54f", 0, 9, 2);
  light.position.set(0, 0.5, 0);
  fire.add(light);

  group.add(bag, pillow, fire);
  bag.receiveShadow = true;
  for (const flame of flames) flame.castShadow = false;

  return {
    group,
    update(state, at, facing, t) {
      const { activity } = state;
      const camping =
        activity.kind === "performing" &&
        activity.commitment.objectId === null &&
        // On a wet night it camps under its umbrella (props.ts draws that).
        (activity.commitment.action.id === "sleep" ||
          activity.commitment.action.id === "umbrella-sleep");
      group.visible = camping;
      if (!camping) {
        light.intensity = 0;
        return;
      }
      toVector(at, group.position);
      orient(frameAt(at).up, facing, group.quaternion);
      const strength = campfireStrength(
        activity.remainingSeconds,
        activity.commitment.action.durationSeconds,
      );
      const flicker = 0.85 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17 + 1) * 0.07;
      flames.forEach((flame, i) => {
        const lick = 1 + Math.sin(t * (9 + i * 3) + i) * 0.15;
        flame.scale.set(strength, strength * flicker * lick, strength);
        flame.position.y = 0.06 + 0.22 * strength * flicker * lick;
      });
      flameMaterial.emissiveIntensity = 1 + 2 * strength;
      light.intensity = 4 * strength * flicker;
    },
  };
}
