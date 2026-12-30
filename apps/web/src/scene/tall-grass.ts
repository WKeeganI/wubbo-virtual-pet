import type { Point, World } from "@wubbo/brain";
import {
  clamp,
  cos,
  dot,
  length,
  max,
  normalize,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  time,
  transformNormalToView,
  uniform,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { grassTufts } from "./grass-layout.ts";
import { groundMatrix } from "./planet-frame.ts";

/*
 * Long grass the pet hides in, drawn cheaply: every tuft is a copy of one small mesh (a few
 * bending blades) in a single InstancedMesh, so all of it is one draw call.
 *
 * The swaying runs on the graphics card. The material's vertex stage is written in TSL
 * (Three's shader language, as TypeScript functions that build a shader: a bit like LINQ
 * expressions that become SQL). It bends each blade by the wind, more towards its tip, and
 * pushes blades aside around the visitor walking through, and around the pet on the move.
 * The CPU only updates a few numbers per frame. The grass doesn't part around a hiding pet;
 * it just rustles now and then, a hint for whoever's looking.
 */

const BLADES = 6;
const BLADE_WIDTH = 0.17;
/** How far blades lean aside (metres, at the tip) for someone walking through. */
const PART = 0.55;
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();

export interface TallGrass {
  /** All the long grass: one batch of tufts per meadow. */
  readonly group: THREE.Group;
  /** Each meadow's batch, where it is and how big, so batches round the back can be hidden. */
  readonly patches: readonly {
    readonly mesh: THREE.Object3D;
    readonly at: Point;
    readonly radius: number;
  }[];
  /**
   * Per frame: where the pet is, whether it's on the move (grass parts) or hiding (grass
   * rustles), and where the visitor is when walking (null when watching from above).
   */
  update(pet: Point, petMoving: boolean, petHiding: boolean, visitor: Point | null): void;
}

/** One tuft: blades fanned out round a point, each a strip that tapers to a tip. Height 1. */
function tuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const base = new THREE.Color("#4a8a34");
  const tip = new THREE.Color("#b4d873");
  const rows = [0, 0.45, 0.8, 1]; // heights along a blade
  for (let b = 0; b < BLADES; b++) {
    const angle = (b / BLADES) * Math.PI * 2 + b * 0.7;
    const spread = 0.08 + (b % 3) * 0.07; // how far from the middle it grows
    const lean = 0.15 + (b % 2) * 0.12; // how far its tip leans out
    const ox = Math.cos(angle) * spread;
    const oz = Math.sin(angle) * spread;
    // The blade faces sideways to its lean, so it's seen broadside from round about.
    const sideX = -Math.sin(angle);
    const sideZ = Math.cos(angle);
    const first = positions.length / 3;
    rows.forEach((h, row) => {
      const half = (BLADE_WIDTH / 2) * (1 - h * 0.85);
      const out = lean * h * h;
      const cx = ox + Math.cos(angle) * out;
      const cz = oz + Math.sin(angle) * out;
      const colour = base.clone().lerp(tip, h);
      const last = row === rows.length - 1;
      for (const side of last ? [0] : [-1, 1]) {
        positions.push(cx + sideX * half * side, h, cz + sideZ * half * side);
        colours.push(colour.r, colour.g, colour.b);
        // Overridden in the material (see normalNode); kept so the geometry is complete.
        normals.push(0, 1, 0);
      }
    });
    // Rows of two vertices (left, right), then a single tip.
    for (let row = 0; row < rows.length - 2; row++) {
      const a = first + row * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const lastPair = first + (rows.length - 2) * 2;
    indices.push(lastPair, lastPair + 1, lastPair + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Builds the long grass for a world's meadows. */
export function createTallGrass(
  world: Pick<World, "meadows" | "obstacles">,
  onStreet: (p: Point, margin: number) => boolean,
): TallGrass {
  const tufts = grassTufts(world, onStreet);
  const geometry = tuftGeometry();

  // Each vertex, once placed on the planet (positionLocal is in the planet's coordinates by
  // the time this runs), is within a blade's length of its tuft's root: near enough to stand
  // in for it. So no per-tuft data is needed, and every meadow's batch shares one material.
  const root = positionLocal;
  const up = normalize(root);

  const far = new THREE.Vector3(1e4, 1e4, 1e4);
  const visitorAt = uniform(far.clone());
  const petAt = uniform(far.clone());
  const petPart = uniform(0); // 1 while the pet walks through
  const petRustle = uniform(0); // 1 while it hides
  const always = uniform(1); // the visitor always parts the grass

  const material = new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.85,
  });
  // How bent this vertex can be: none at the root, most at the tip. Measured on the tuft's
  // own shape (its height runs 0 to 1), since by the time this runs the vertex has already
  // been placed on the planet (positionLocal is in planet coordinates, not the tuft's).
  const bend = positionGeometry.y.mul(positionGeometry.y);
  // Wind: two waves rolling across the patch, so neighbouring tufts move together.
  const gust = sin(time.mul(1.3).add(root.x.mul(0.35)).add(root.z.mul(0.2)).add(root.y.mul(0.25)))
    .mul(0.12)
    .add(sin(time.mul(2.9).add(root.x.mul(1.1)).sub(root.z.mul(0.7))).mul(0.04));
  let push = vec3(0.7, 0.2, 0.4).mul(gust);
  // Parting round the visitor, and round the pet on the move.
  const away = (from: typeof petAt, strength: typeof petPart) => {
    const offset = root.sub(from);
    const distance = max(length(offset), 0.001);
    return offset.div(distance).mul(smoothstep(1.1, 0.2, distance).mul(strength).mul(PART));
  };
  push = push.add(away(visitorAt, always)).add(away(petAt, petPart));
  // A hiding pet rustles the grass right round it, now and then.
  const near = smoothstep(1.4, 0.3, length(root.sub(petAt)));
  const twitch = clamp(sin(time.mul(0.9)).mul(4).sub(3), 0, 1); // short bursts
  push = push.add(
    vec3(sin(time.mul(23)), cos(time.mul(17)), cos(time.mul(19))).mul(
      near.mul(petRustle).mul(twitch).mul(0.08),
    ),
  );
  // Lean along the ground (the push with its up-and-down part taken away), most at the tip,
  // sinking a little as it leans, so a blade bends rather than stretches.
  const along = push.sub(up.mul(dot(push, up)));
  material.positionNode = positionLocal
    .add(along.mul(bend))
    .sub(up.mul(length(along).mul(bend).mul(0.35)));

  // Light every blade as if it faced straight up from the ground, front or back. Blades are
  // seen from both sides, and the back of a thin card would otherwise light as if facing
  // down: nearly black. (Normals here are in view space.)
  material.normalNode = transformNormalToView(up);

  const group = new THREE.Group();
  const colour = new THREE.Color();
  const turn = new THREE.Quaternion();
  const local = new THREE.Matrix4();
  const patches = world.meadows.map((meadow, index) => {
    const mine = tufts.filter((t) => t.meadow === index);
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, mine.length));
    mesh.count = mine.length;
    mine.forEach((t, i) => {
      turn.setFromAxisAngle(UP, t.turn);
      local.compose(ORIGIN, turn, new THREE.Vector3(1, t.height, 1));
      mesh.setMatrixAt(i, groundMatrix(t.at).multiply(local));
      colour.setHSL(0.25 + t.shade * 0.03, 0.4, 0.8 + t.shade * 0.1);
      mesh.setColorAt(i, colour);
    });
    mesh.receiveShadow = true;
    // No shadows cast: thousands of thin blades would cost a lot in the shadow pass for little.
    mesh.castShadow = false;
    group.add(mesh);
    return { mesh, at: meadow.at, radius: meadow.radius };
  });

  return {
    group,
    patches,
    update(pet, petMoving, petHiding, visitor) {
      petAt.value.set(pet.x, pet.y, pet.z);
      petPart.value = petMoving ? 1 : 0;
      petRustle.value = petHiding ? 1 : 0;
      if (visitor) visitorAt.value.set(visitor.x, visitor.y, visitor.z);
      else visitorAt.value.copy(far);
    },
  };
}
