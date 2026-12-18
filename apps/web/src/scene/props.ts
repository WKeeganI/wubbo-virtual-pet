import { frameAt, type PetState, type Point } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { sandcastleBuilt } from "./outings.ts";
import { orient, toVector } from "./planet-frame.ts";
import { ballFlight } from "./reactions.ts";

/*
 * The things Wubbo spawns wherever he is when he decides to use them: his bowl, his ball, his
 * tub, and his umbrella when it rains (over his camp, too, on a wet night). Each pops into
 * being beside him (a quick grow from nothing) and vanishes when he's done, so you can come
 * across him having a bath in the middle of the desert. His sandcastle on the beach goes up a
 * piece at a time as he builds it. Also the ball a visitor throws him: it flies in an arc,
 * lands near him, and fades away.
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

/** A piece of the sandcastle, and how far along the building (0 to 1) it goes up. */
interface SandcastlePiece {
  readonly mesh: THREE.Object3D;
  readonly from: number;
}

const SAND = "#e6c98f";
/** Damp sand, darker: the door, and the moat dug round it. */
const DAMP = "#b8935a";

/**
 * His sandcastle, knee-high to him: a heap of sand, then the keep, four round towers one by
 * one, a door, battlements, a shell by the door, a flag on top and, last, a moat. Its front
 * (+z) faces away from him, so the door is on his side.
 */
function sandcastle(): { group: THREE.Group; pieces: SandcastlePiece[] } {
  const group = new THREE.Group();
  const pieces: SandcastlePiece[] = [];
  const sand = material(SAND, 0.95);
  const damp = material(DAMP, 0.95);
  function add(mesh: THREE.Object3D, from: number) {
    group.add(mesh);
    pieces.push({ mesh, from });
  }
  const at = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    return mesh;
  };

  add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.1, 20), sand), 0, 0.05, 0), 0);
  const keep = at(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.42), sand), 0, 0.25, 0);
  keep.castShadow = true;
  add(keep, 0.12);
  // The towers go up one after another, round the keep's corners.
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].forEach(([x = 0, z = 0], i) => {
    const tower = new THREE.Group();
    tower.add(
      at(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.46, 10), sand), 0, 0.23, 0),
    );
    // A lip round the top, as if turned out of a bucket.
    tower.add(
      at(new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.105, 0.06, 10), sand), 0, 0.48, 0),
    );
    tower.position.set(x * 0.24, 0.1, z * 0.24);
    add(tower, 0.28 + i * 0.12);
  });
  add(at(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.02), damp), 0, 0.175, -0.215), 0.74);
  // Battlements: a little block at each corner of the keep's top, and one in each side's middle.
  const battlements = new THREE.Group();
  for (const [x, z] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [0.17, 0.17],
    [-0.17, 0.17],
    [0, -0.17],
    [0, 0.17],
    [-0.17, 0],
    [0.17, 0],
  ] as const) {
    battlements.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), sand), x, 0.435, z));
  }
  add(battlements, 0.8);
  // A flattened shell, in a group of its own so the grow (which scales the group) keeps it flat.
  const shell = new THREE.Group();
  const scallop = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), material("#f7d6d0", 0.4));
  scallop.scale.y = 0.5;
  shell.add(scallop);
  shell.position.set(0.11, 0.11, -0.34);
  add(shell, 0.86);
  // A twig with a little red flag, stuck in the top of the keep.
  const flag = new THREE.Group();
  flag.add(
    at(
      new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), material("#7c5a3a")),
      0,
      0.16,
      0,
    ),
  );
  const pennant = new THREE.Shape();
  pennant.moveTo(0, 0);
  pennant.lineTo(0.16, -0.045);
  pennant.lineTo(0, -0.09);
  const cloth = new THREE.Mesh(
    new THREE.ShapeGeometry(pennant),
    new THREE.MeshStandardMaterial({ color: "#e5484d", roughness: 0.6, side: THREE.DoubleSide }),
  );
  cloth.position.set(0.012, 0.31, 0);
  flag.add(cloth);
  flag.position.y = 0.4;
  add(flag, 0.92);
  const moat = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.78, 28), damp);
  moat.rotation.x = -Math.PI / 2;
  moat.position.y = 0.012;
  add(moat, 0.98);
  return { group, pieces };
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
  const castle = sandcastle();
  castle.group.visible = false;
  group.add(castle.group);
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

      // The sandcastle, in front of him on the beach (he has his back to the lake), its
      // pieces going up as he builds, each with the same quick grow.
      const building =
        using === "sandcastle" && state.activity.kind === "performing"
          ? sandcastleBuilt(
              state.activity.remainingSeconds,
              state.activity.commitment.action.durationSeconds,
            )
          : null;
      castle.group.visible = building !== null;
      if (building !== null) besidePet(castle.group, at, facing, 0.95);
      for (const { mesh, from } of castle.pieces) {
        const shown = building !== null && building >= from;
        if (shown && !mesh.visible) since.set(mesh, t);
        mesh.visible = shown;
        if (!shown) continue;
        const grow = Math.min(1, (t - (since.get(mesh) ?? t)) / POP);
        mesh.scale.setScalar(Math.max(0.01, grow * (1 + Math.sin(grow * Math.PI) * 0.15)));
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
