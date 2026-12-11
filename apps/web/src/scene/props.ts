import { frameAt, type PetState, type Point } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { orient, toVector } from "./planet-frame.ts";
import { ballFlight } from "./reactions.ts";

/*
 * The things Wubbo spawns wherever he is when he decides to use them: his bowl, his ball, his
 * tub, and his umbrella when it rains (over his camp, too, on a wet night). Each pops into being beside him (a quick grow from nothing) and vanishes when he's
 * done, so you can come across him having a bath in the middle of the desert. Also the ball a
 * visitor throws him: it flies in an arc, lands near him, and fades away.
 */

export interface Props {
  readonly group: THREE.Group;
  /** A visitor throws the pet its ball, from where they stand to `to`, `t` seconds in. */
  throwBall(from: Point, to: Point, t: number): void;
  /** Shows whatever the pet's using beside it, drawn at `at` facing `facing` along the ground. */
  update(state: PetState, at: Point, facing: Point, t: number): void;
}

/** How long a prop takes to pop into being, seconds. */
const POP = 0.3;
/** How long a thrown ball lies where it lands before it vanishes, seconds. */
const BALL_LINGERS = 2.5;

const material = (color: string, roughness = 0.6) =>
  new THREE.MeshStandardMaterial({ color, roughness });

function bowl(): THREE.Group {
  const group = new THREE.Group();
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.26, 20), material("#f28c38"));
  dish.position.y = 0.13;
  const food = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.05, 20),
    material("#8a5a2b"),
  );
  food.position.y = 0.25;
  group.add(dish, food);
  return group;
}

function ball(): THREE.Mesh {
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), material("#e5484d", 0.5));
  sphere.castShadow = true;
  return sphere;
}

/** A little enamel tub on feet, full of water: the pet sits in it. */
function tub(): THREE.Group {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.7, 0.5, 24),
    material("#f1f5f9", 0.3),
  );
  shell.position.y = 0.33;
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.74, 24),
    new THREE.MeshStandardMaterial({
      color: "#7cc8ee",
      roughness: 0.1,
      transparent: true,
      opacity: 0.85,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.55;
  group.add(shell, water);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), material("#c9a227", 0.4));
    foot.position.set(Math.cos(angle) * 0.6, 0.06, Math.sin(angle) * 0.6);
    group.add(foot);
  }
  return group;
}

/**
 * His umbrella: stuck in the ground beside him and leaning over, so its canopy (yellow, eight
 * panels) keeps him dry, high enough to clear his head. Drawn the same over his camp at night.
 */
function umbrella(): THREE.Group {
  const group = new THREE.Group();
  // Leaning in from 0.75 m to his side, so the canopy is right over him.
  const lean = new THREE.Group();
  const height = 1.9;
  lean.position.x = 0.75;
  lean.rotation.z = Math.atan2(0.7, height);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, height, 6),
    material("#4b5563", 0.4),
  );
  pole.position.y = height / 2;
  // Open underneath, so it's seen from both sides.
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 0.42, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: "#ffcc33", roughness: 0.5, side: THREE.DoubleSide }),
  );
  canopy.position.y = height + 0.12;
  canopy.castShadow = true;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), material("#e5484d", 0.4));
  tip.position.y = height + 0.36;
  lean.add(pole, canopy, tip);
  group.add(lean);
  return group;
}

/** The free action the pet's doing on the spot, if any (spawned things go with these). */
function usingOnTheSpot(state: PetState): string | null {
  const { activity } = state;
  if (activity.kind !== "performing" || activity.commitment.objectId !== null) return null;
  return activity.commitment.action.id;
}

export function createProps(): Props {
  const group = new THREE.Group();
  const spawned = {
    eat: bowl(),
    play: ball(),
    bathe: tub(),
    umbrella: umbrella(),
    // Over its camp (camp.ts draws the sleeping bag and fire).
    "umbrella-sleep": umbrella(),
  } as const;
  for (const prop of Object.values(spawned)) {
    prop.visible = false;
    group.add(prop);
  }
  /** When each prop appeared, for its pop. */
  const since = new Map<THREE.Object3D, number>();
  const thrown = ball();
  thrown.visible = false;
  group.add(thrown);
  let flight: { from: Point; to: Point; startedAt: number; landedAt: number | null } | null = null;

  const up = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  /** Places a prop `forward` metres in front of the pet, raised `lift`. */
  function besidePet(prop: THREE.Object3D, at: Point, facing: Point, forward: number, lift = 0) {
    toVector(at, prop.position)
      .addScaledVector(toVector(frameAt(at).up, up), lift)
      .addScaledVector(toVector(facing, ahead), forward);
    orient(frameAt(at).up, facing, prop.quaternion);
  }

  return {
    group,

    throwBall(from, to, t) {
      flight = { from, to, startedAt: t, landedAt: null };
    },

    update(state, at, facing, t) {
      const using = usingOnTheSpot(state);
      for (const [action, prop] of Object.entries(spawned)) {
        const shown = using === action;
        if (shown && !prop.visible) since.set(prop, t);
        prop.visible = shown;
        if (!shown) continue;
        // A quick grow from nothing: it appears, as if he'd conjured it.
        const grow = Math.min(1, (t - (since.get(prop) ?? t)) / POP);
        prop.scale.setScalar(Math.max(0.01, grow * (1 + Math.sin(grow * Math.PI) * 0.15)));
        if (action === "eat") besidePet(prop, at, facing, 0.75);
        if (action === "bathe") besidePet(prop, at, facing, 0);
        if (action === "umbrella" || action === "umbrella-sleep") besidePet(prop, at, facing, 0);
        if (action === "play") {
          // Bouncing about in front of him.
          besidePet(prop, at, facing, 0.8, 0.3 + Math.abs(Math.sin(t * 6 + 1)) * 0.6);
        }
      }

      // A thrown ball: its flight, then a moment lying where it landed.
      if (flight) {
        const inAir = ballFlight(flight.from, flight.to, t - flight.startedAt);
        if (!inAir) flight.landedAt ??= t;
        const where = inAir ?? { position: flight.to, height: 0 };
        thrown.visible = inAir !== null || t - (flight.landedAt ?? t) < BALL_LINGERS;
        toVector(where.position, thrown.position).addScaledVector(
          toVector(frameAt(where.position).up, up),
          0.3 + where.height,
        );
        if (!thrown.visible) flight = null;
      } else {
        thrown.visible = false;
      }
    },
  };
}
