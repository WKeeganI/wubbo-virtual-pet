import type { PetState } from "@wubbo/brain";
import * as THREE from "three/webgpu";

/** How the blob should look right now. Every field eases towards its target each frame. */
interface Pose {
  /** Height of the hop, in metres. */
  hop: number;
  /** Vertical squash (1 = round, below 1 = flattened). */
  squash: number;
  /** Forward lean in radians (positive = nose down). */
  lean: number;
  /** 1 = eyes open, 0 = closed. */
  eyesOpen: number;
}

const BODY_COLOUR = "#7fd6c2";
const BODY_RADIUS = 0.6;

export interface PetMesh {
  readonly group: THREE.Group;
  /** Poses the blob for the pet's activity. `t` is seconds since the page loaded. */
  animate(state: PetState, t: number, dt: number): void;
}

/** A placeholder wubbo: a soft round blob with eyes, cheeks and little feet. */
export function createPetMesh(): PetMesh {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const skin = new THREE.MeshStandardMaterial({ color: BODY_COLOUR, roughness: 0.55 });
  const blob = new THREE.Mesh(new THREE.SphereGeometry(BODY_RADIUS, 40, 28), skin);
  blob.scale.set(1.05, 0.88, 1);
  blob.position.y = BODY_RADIUS * 0.88;
  blob.castShadow = true;
  body.add(blob);

  const eyeMaterial = new THREE.MeshBasicMaterial({ color: "#1f2937" });
  const shine = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const eyes: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), eyeMaterial));
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), shine);
    glint.position.set(0.02, 0.03, 0.06);
    eye.add(glint);
    eye.position.set(side * 0.2, 0.62, 0.5);
    eyes.push(eye);
    body.add(eye);

    const cheek = new THREE.Mesh(
      new THREE.CircleGeometry(0.07, 16),
      new THREE.MeshBasicMaterial({ color: "#ff9fb2", transparent: true, opacity: 0.8 }),
    );
    cheek.position.set(side * 0.33, 0.5, 0.48);
    cheek.rotation.y = side * 0.55;
    body.add(cheek);

    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), skin);
    foot.scale.set(1, 0.5, 1.3);
    foot.position.set(side * 0.25, 0.05, 0.15);
    foot.castShadow = true;
    group.add(foot);
  }

  const pose: Pose = { hop: 0, squash: 1, lean: 0, eyesOpen: 1 };

  function targetPose(state: PetState, t: number): Pose {
    const { activity } = state;
    if (activity.kind === "moving") {
      const phase = Math.abs(Math.sin(t * 9));
      return { hop: phase * 0.22, squash: 0.92 + phase * 0.14, lean: 0.12, eyesOpen: 1 };
    }
    if (activity.kind === "idle") return { hop: 0, squash: 1, lean: 0, eyesOpen: 1 };

    const breathe = Math.sin(t * 2) * 0.025;
    switch (activity.commitment.action.id) {
      case "eat":
        return { hop: 0, squash: 0.97, lean: 0.35 + Math.sin(t * 7) * 0.12, eyesOpen: 0.6 };
      case "sleep":
      case "nap":
        return { hop: 0, squash: 0.72 + Math.sin(t * 1.2) * 0.03, lean: 0, eyesOpen: 0 };
      case "play": {
        const phase = Math.abs(Math.sin(t * 6));
        return { hop: phase * 0.45, squash: 0.85 + phase * 0.25, lean: -0.1, eyesOpen: 1 };
      }
      case "bathe":
        return {
          hop: 0,
          squash: 0.9 + Math.sin(t * 5) * 0.06,
          lean: Math.sin(t * 3) * 0.15,
          eyesOpen: 0.3,
        };
      case "hide": {
        // Crouched low in the grass, peeking up for a moment every few seconds.
        const peek = Math.max(0, Math.sin(t * 0.9) * 4 - 3);
        return { hop: peek * 0.3, squash: 0.62 + peek * 0.2, lean: -0.1 * peek, eyesOpen: 1 };
      }
      case "chat": {
        const phase = Math.max(0, Math.sin(t * 4));
        return { hop: phase * 0.12, squash: 1, lean: -0.35, eyesOpen: 1 };
      }
      default:
        return { hop: 0, squash: 1 + breathe, lean: 0, eyesOpen: 1 };
    }
  }

  return {
    group,
    animate(state, t, dt) {
      const target = targetPose(state, t);
      // Ease each value a fraction of the way to its target, independent of frame rate.
      const ease = 1 - Math.exp(-dt * 12);
      pose.hop += (target.hop - pose.hop) * ease;
      pose.squash += (target.squash - pose.squash) * ease;
      pose.lean += (target.lean - pose.lean) * ease;
      pose.eyesOpen += (target.eyesOpen - pose.eyesOpen) * ease;

      body.position.y = pose.hop;
      body.scale.set(1 + (1 - pose.squash) * 0.5, pose.squash, 1 + (1 - pose.squash) * 0.5);
      body.rotation.x = pose.lean;
      for (const eye of eyes) eye.scale.y = Math.max(0.08, pose.eyesOpen);
    },
  };
}
