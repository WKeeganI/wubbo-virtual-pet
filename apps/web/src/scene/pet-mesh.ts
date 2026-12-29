import type { PetState } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { cueAt } from "../audio/cues.ts";
import type { Effect } from "../audio/effects.ts";
import { createBoat, SEAT, strokeAt } from "./boat.ts";
import { coatMaterial } from "./coat.ts";
import { createEmote, emoteAt } from "./emotes.ts";
import { playBounce, advanceGait, footAt, STANDING, waddle } from "./gait.ts";
import { discovered, expressionAt, moodOf, sleepLetter } from "./expressions.ts";
import { createFace } from "./pet-face.ts";
import { createLooks } from "./looks.ts";
import {
  HEARTS,
  heartAt,
  REACTION_SECONDS,
  reactionPose,
  snackAt,
  type Reaction,
} from "./reactions.ts";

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
  /** Poses the pet and returns the sound, if any, that falls on this frame. */
  animate(
    state: PetState,
    t: number,
    dt: number,
    motion?: { metres: number; turn: number },
  ): Effect | null;
  /** Starts a visitor or discovery reaction at time `t`. */
  react(kind: Reaction | null, t: number): void;
}

/** The original blob and face stay under every coat. */
export function createPetMesh(): PetMesh {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const feet = new THREE.Group();
  const rider = new THREE.Group();
  const boat = createBoat();
  boat.group.visible = false;
  rider.add(body, feet);
  group.add(rider, boat.group);
  let gait = STANDING;

  const skin = coatMaterial();
  skin.color.set(BODY_COLOUR);
  skin.roughness = 0.55;
  const blob = new THREE.Mesh(new THREE.SphereGeometry(BODY_RADIUS, 40, 28), skin);
  blob.scale.set(1.05, 0.88, 1);
  blob.position.y = BODY_RADIUS * 0.88;
  blob.castShadow = true;
  body.add(blob);
  const dress = createLooks(body, skin);

  const express = createFace(body, skin);
  const emote = createEmote(rider);
  const shoes = [-1, 1].map((side) => {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), skin);
    foot.scale.set(1, 0.5, 1.3);
    foot.position.set(side * 0.25, 0.05, 0.15);
    foot.castShadow = true;
    feet.add(foot);
    return { foot, side };
  });

  const pose: Pose = { hop: 0, squash: 1, lean: 0, eyesOpen: 1 };

  // A fishing rod, held out over the water, with a line down to a float. Shown while fishing.
  const rod = createFishingRod();
  rod.group.visible = false;
  group.add(rod.group);

  // Props for reactions: a snack that drops in front of it, and hearts that float up. Hidden
  // until needed; children of the group, so they move and turn with the pet.
  const snack = createSnack();
  snack.visible = false;
  rider.add(snack);
  const heartGeometry = createHeartGeometry();
  const petTurn = new THREE.Quaternion();
  // Face the viewer even on the far side of the planet, cancelling the pet's own turn.
  function billboard(geometry: THREE.BufferGeometry, colour: string) {
    const icon = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: colour,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    icon.visible = false;
    icon.onBeforeRender = (_renderer, _scene, camera) => {
      group.getWorldQuaternion(petTurn);
      icon.quaternion.copy(petTurn.invert().multiply(camera.quaternion));
      icon.updateMatrixWorld();
    };
    rider.add(icon);
    return icon;
  }
  const hearts = Array.from({ length: HEARTS }, () => {
    const heart = billboard(heartGeometry, "#ff6b8b");
    heart.scale.setScalar(2.2);
    return heart;
  });
  const zGeometry = new THREE.ShapeGeometry(
    new THREE.Shape([
      new THREE.Vector2(-0.42, 0.5),
      new THREE.Vector2(0.42, 0.5),
      new THREE.Vector2(0.42, 0.3),
      new THREE.Vector2(-0.12, -0.28),
      new THREE.Vector2(0.42, -0.28),
      new THREE.Vector2(0.42, -0.5),
      new THREE.Vector2(-0.42, -0.5),
      new THREE.Vector2(-0.42, -0.3),
      new THREE.Vector2(0.12, 0.28),
      new THREE.Vector2(-0.42, 0.28),
    ]),
  );
  const snores = Array.from({ length: 3 }, () => billboard(zGeometry, "#766acf"));
  let previousToday: PetState["today"] | undefined;
  let reaction: { kind: Reaction; startedAt: number } | null = null;

  function targetPose(state: PetState, t: number): Pose {
    const { activity } = state;
    if (activity.kind === "moving") {
      return { hop: 0, squash: 1, lean: gait.weight * 0.09, eyesOpen: 1 };
    }
    if (activity.kind === "idle")
      return { hop: 0, squash: 1 + Math.sin(t * 2) * 0.02, lean: 0, eyesOpen: 1 };

    const breathe = Math.sin(t * 2) * 0.025;
    switch (activity.commitment.action.id) {
      case "eat":
        return { hop: 0, squash: 0.97, lean: 0.35 + Math.sin(t * 7) * 0.12, eyesOpen: 0.6 };
      case "sleep":
      case "umbrella-sleep":
      case "nap":
        return { hop: 0, squash: 0.72 + Math.sin(t * 1.2) * 0.03, lean: 0, eyesOpen: 0 };
      case "play": {
        return playBounce(t);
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
      case "explore": {
        // Having a look round: little hops now and then, peering up at things.
        const hop = Math.max(0, Math.sin(t * 1.7) * 3 - 2);
        return {
          hop: hop * 0.15,
          squash: 1 + breathe,
          lean: -0.2 + Math.sin(t * 0.8) * 0.12,
          eyesOpen: 1,
        };
      }
      case "umbrella":
        // Snug under its umbrella, watching the rain.
        return { hop: 0, squash: 0.86 + breathe, lean: 0.05, eyesOpen: 0.8 };
      case "fish":
        // Settled on the bank, watching the float.
        return { hop: 0, squash: 0.9 + breathe, lean: 0.12, eyesOpen: 0.85 };
      case "swim": {
        // Paddling: a little bob and a lean into each stroke.
        const stroke = Math.sin(t * 4.2);
        return { hop: 0, squash: 0.94 + stroke * 0.03, lean: 0.12 + stroke * 0.06, eyesOpen: 1 };
      }
      case "sandcastle": {
        // Leaning over its castle, patting the sand down, with a little bounce now and then.
        const pat = Math.abs(Math.sin(t * 5));
        const bounce = Math.max(0, Math.sin(t * 0.9) * 4 - 3);
        return {
          hop: bounce * 0.12,
          squash: 0.9 + pat * 0.05,
          lean: 0.3 + pat * 0.12,
          eyesOpen: 1,
        };
      }
      case "row":
        return { hop: 0, squash: 0.88, lean: 0, eyesOpen: 1 };
      default:
        return { hop: 0, squash: 1 + breathe, lean: 0, eyesOpen: 1 };
    }
  }

  return {
    group,
    react(kind, t) {
      reaction = kind ? { kind, startedAt: t } : null;
    },

    animate(state, t, dt, motion) {
      if (reaction && t - reaction.startedAt >= REACTION_SECONDS[reaction.kind]) reaction = null;
      if (!reaction && discovered(previousToday, state.today)) {
        reaction = { kind: "discover", startedAt: t };
      }
      previousToday = state.today;
      const age = reaction ? t - reaction.startedAt : 0;
      const mood = moodOf(state, reaction?.kind, age);
      if (mood === "sleeping") reaction = null;
      const reacting = reaction ? reactionPose(reaction.kind, age) : null;
      const face = expressionAt(mood, t);
      const action =
        state.activity.kind === "performing" ? state.activity.commitment.action.id : null;
      const look = dress(state.looks);
      const walking = !reaction && state.activity.kind === "moving";
      const previousFoot = Math.floor(gait.phase);
      gait = advanceGait(
        gait,
        walking && motion ? motion.metres / look.size : 0,
        motion?.turn ?? 0,
        dt,
      );
      const walk = waddle(gait);
      const stroke = action === "row" ? strokeAt(t) : null;
      boat.group.visible = stroke !== null;
      rider.position.y = stroke ? SEAT : 0;
      const target = targetPose(state, t);
      if (stroke) {
        boat.row(stroke);
        target.lean = stroke.lean;
      }
      if (!reaction && (state.activity.kind === "idle" || action === "sit")) {
        target.hop += face.skip * 0.14;
        target.squash += 0.07 * face.skip - 0.08 * face.crouch;
      }
      // Ease each value a fraction of the way to its target, independent of frame rate.
      const ease = 1 - Math.exp(-dt * 12);
      const goal = reacting ?? target;
      pose.hop += (goal.hop - pose.hop) * ease;
      pose.squash += (goal.squash - pose.squash) * ease;
      pose.lean += (goal.lean + face.lean - pose.lean) * ease;
      pose.eyesOpen += (goal.eyesOpen - pose.eyesOpen) * ease;

      body.position.y = pose.hop + walk.rise;
      // Travel can share the curious face with exploring. Save the question for a closer look.
      const travelling = walking || stroke !== null;
      emote(
        mood === "curious" && travelling ? null : emoteAt(mood, t, reaction?.kind, age),
        body.position.y,
      );
      feet.position.y = pose.hop;
      for (const { side, foot } of shoes) {
        const step = footAt(gait, side);
        foot.position.set(side * 0.25, 0.055 + step.y, 0.15 + step.z);
        foot.rotation.x = step.pitch;
      }
      const height = pose.squash + walk.squash;
      const width = 1 + (1 - height) * 0.5;
      group.scale.setScalar(look.size);
      body.scale.set(width, height * look.roundness, width);
      body.rotation.x = pose.lean;
      body.rotation.z += (face.roll + walk.roll - body.rotation.z) * ease;
      body.position.x = Math.sin(body.rotation.z) * 0.46 + walk.shift;
      express(
        mood,
        face,
        action,
        pose.eyesOpen,
        reacting?.blush ?? face.blush,
        t,
        ease,
        walk.swing,
        stroke,
      );
      snores.forEach((z, i) => {
        z.visible = mood === "sleeping";
        if (!z.visible) return;
        const letter = sleepLetter(i, t);
        z.position.set(letter.x, letter.y, 0.15);
        z.scale.setScalar(letter.size);
        z.material.opacity = letter.opacity;
      });

      const fishing = action === "fish";
      rod.group.visible = fishing;
      if (fishing) rod.bob(t);

      const food = reaction?.kind === "feed" ? snackAt(age) : null;
      snack.visible = food !== null;
      if (food) {
        snack.position.set(0, food.height, 0.75);
        snack.scale.setScalar(Math.max(0.01, food.scale));
      }
      hearts.forEach((heart, i) => {
        const floating = reaction?.kind === "pat" ? heartAt(i, age) : null;
        heart.visible = floating !== null;
        if (!floating) return;
        heart.position.set(floating.drift, 1.16 + floating.rise * 0.59, 0.2);
        heart.material.opacity = floating.opacity;
      });
      const footDown = walking && Math.floor(gait.phase) !== previousFoot;
      return cueAt(t, dt, mood, action, footDown, reaction?.kind, age);
    },
  };
}

/** Where the rod's tip is and where its float sits on the water, in the pet's own frame. */
const ROD_TIP = new THREE.Vector3(0.53, 1.5, 1.6);
const FLOAT_AT = new THREE.Vector3(0.45, 0.14, 2.3);

/**
 * A fishing rod held out in front, its line hanging to a red and white float that bobs on the
 * water (the pet sits a metre back from the lake's edge, facing it).
 */
function createFishingRod(): { readonly group: THREE.Group; bob(t: number): void } {
  const group = new THREE.Group();
  const grip = new THREE.Vector3(0.43, 0.37, 0.56);
  const along = ROD_TIP.clone().sub(grip);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.025, along.length(), 6),
    new THREE.MeshStandardMaterial({ color: "#8b6a4e", roughness: 0.8 }),
  );
  // A cylinder stands along y: turn it to run from the grip to the tip.
  pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
  pole.position.copy(grip).addScaledVector(along, 0.5);
  const line = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 1, 4),
    new THREE.MeshBasicMaterial({ color: "#e5e7eb" }),
  );
  const float = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#e5484d", roughness: 0.5 }),
  );
  const bottom = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.5 }),
  );
  float.add(top, bottom);
  group.add(pole, line, float);
  const up = new THREE.Vector3(0, 1, 0);
  const span = new THREE.Vector3();
  return {
    group,
    bob(t) {
      // A gentle bob, and now and then a sharper dip: a nibble.
      const nibble = Math.max(0, Math.sin(t * 0.7) * 6 - 5) * 0.06;
      float.position.copy(FLOAT_AT).setY(FLOAT_AT.y + Math.sin(t * 2.4) * 0.02 - nibble);
      // The line runs from the tip to the float, wherever it's bobbed to.
      span.copy(float.position).sub(ROD_TIP);
      line.scale.y = span.length();
      line.quaternion.setFromUnitVectors(up, span.clone().normalize());
      line.position.copy(ROD_TIP).addScaledVector(span, 0.5);
    },
  };
}

/** An apple: a red ball with a stalk and a leaf. */
function createSnack(): THREE.Group {
  const apple = new THREE.Group();
  const fruit = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 14, 10),
    new THREE.MeshStandardMaterial({ color: "#e0453a", roughness: 0.45 }),
  );
  fruit.scale.y = 0.9;
  fruit.castShadow = true;
  const stalk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.012, 0.07, 5),
    new THREE.MeshStandardMaterial({ color: "#6b4a2b" }),
  );
  stalk.position.y = 0.13;
  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 6, 4),
    new THREE.MeshStandardMaterial({ color: "#5aa64a" }),
  );
  leaf.scale.set(1.4, 0.4, 0.8);
  leaf.position.set(0.04, 0.15, 0);
  apple.add(fruit, stalk, leaf);
  return apple;
}

/** A small flat heart, facing forward. */
function createHeartGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.07);
  shape.bezierCurveTo(-0.11, 0.0, -0.08, 0.09, 0, 0.04);
  shape.bezierCurveTo(0.08, 0.09, 0.11, 0.0, 0, -0.07);
  return new THREE.ShapeGeometry(shape, 6);
}
