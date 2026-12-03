import { createRng, randomBetween, type Obstacle, type Rng, type World } from "@wubbo/brain";
import * as THREE from "three/webgpu";

/*
 * Everything in the world that isn't an object the pet uses: trees, bushes, rocks and the
 * buildings, drawn from the world's obstacle list.
 *
 * Kept light on purpose. Each kind of repeated thing is one InstancedMesh: one draw call for
 * all 160-odd trees, however many there are, with each copy given its own size, turn and
 * shade so they don't look cloned. Shapes are low-poly.
 */

type Circle = Extract<Obstacle, { shape: "circle" }>;
type Box = Extract<Obstacle, { shape: "box" }>;

const PET_COLOUR = "#7fd6c2";

/** Shared by every window, so night-time glow is one value to change. */
export const windowMaterial = new THREE.MeshStandardMaterial({
  color: "#ffe9a8",
  emissive: "#ffcf66",
  emissiveIntensity: 0,
  roughness: 0.4,
});

export interface Scenery {
  readonly group: THREE.Group;
  /** Windows glow at night: 0 (day) to 1 (night). */
  setNight(nightness: number): void;
  /** Shows the "the pet's in here" marker over a building (by its kind), or hides it. */
  showMarker(buildingKind: string | null, elapsedSeconds: number): void;
  /** The centre of a building's roof, for the marker. */
  roofOf(kind: string): THREE.Vector3 | null;
}

function shade(rng: Rng, base: string, spread: number): THREE.Color {
  const colour = new THREE.Color(base);
  const hsl = { h: 0, s: 0, l: 0 };
  colour.getHSL(hsl);
  return colour.setHSL(
    hsl.h + randomBetween(rng, -spread, spread) * 0.08,
    hsl.s,
    Math.min(1, Math.max(0, hsl.l + randomBetween(rng, -spread, spread) * 0.12)),
  );
}

/** Fills an InstancedMesh, one copy per item, via `place` (which positions `dummy`). */
function instanced<T>(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly T[],
  place: (item: T, dummy: THREE.Object3D, index: number) => THREE.Color | null,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = items.length;
  const dummy = new THREE.Object3D();
  items.forEach((item, i) => {
    dummy.position.set(0, 0, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    const colour = place(item, dummy, i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (colour) mesh.setColorAt(i, colour);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Trees: trunks, and leafy tops in two shapes (round and pine), all batched. */
function trees(circles: readonly Circle[]): THREE.Object3D[] {
  const rng = createRng(7);
  const looks = circles.map((c) => ({
    c,
    pine: rng.next() < 0.35,
    turn: rng.next() * Math.PI * 2,
  }));
  const trunkGeometry = new THREE.CylinderGeometry(0.75, 1, 1, 6);
  trunkGeometry.translate(0, 0.5, 0);
  const trunks = instanced(
    trunkGeometry,
    new THREE.MeshStandardMaterial({ color: "#7c5a3a", roughness: 0.9 }),
    looks,
    ({ c }, dummy) => {
      dummy.position.set(c.x, 0, c.z);
      dummy.scale.set(c.radius, c.height * 0.45, c.radius);
      return null;
    },
  );
  const leaves = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85 });
  const roundGeometry = new THREE.IcosahedronGeometry(1, 0);
  const round = instanced(
    roundGeometry,
    leaves,
    looks.filter((l) => !l.pine),
    ({ c, turn }, dummy) => {
      const size = c.height * 0.32;
      dummy.position.set(c.x, c.height * 0.62, c.z);
      dummy.rotation.y = turn;
      dummy.scale.set(size, size * 0.9, size);
      return shade(rng, "#3f9b4f", 1);
    },
  );
  const pineGeometry = new THREE.ConeGeometry(1, 1, 7);
  pineGeometry.translate(0, 0.5, 0);
  const pines = instanced(
    pineGeometry,
    leaves,
    looks.filter((l) => l.pine),
    ({ c, turn }, dummy) => {
      dummy.position.set(c.x, c.height * 0.3, c.z);
      dummy.rotation.y = turn;
      dummy.scale.set(c.height * 0.22, c.height * 0.85, c.height * 0.22);
      return shade(rng, "#2f7d4a", 1);
    },
  );
  return [trunks, round, pines];
}

function bushes(circles: readonly Circle[]): THREE.Object3D {
  const rng = createRng(11);
  return instanced(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 }),
    circles,
    (c, dummy) => {
      dummy.position.set(c.x, c.height * 0.4, c.z);
      dummy.rotation.y = rng.next() * Math.PI * 2;
      dummy.scale.set(c.radius * 1.15, c.height * 0.6, c.radius * 1.15);
      return shade(rng, "#4f9d3a", 1);
    },
  );
}

function rocks(circles: readonly Circle[]): THREE.Object3D {
  const rng = createRng(13);
  return instanced(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 }),
    circles,
    (c, dummy) => {
      dummy.position.set(c.x, c.height * 0.3, c.z);
      dummy.rotation.set(rng.next() * 3, rng.next() * 3, rng.next() * 3);
      dummy.scale.set(c.radius, c.height * 0.7, c.radius);
      return shade(rng, "#9ca3af", 0.6);
    },
  );
}

/** Which way a building's door faces: towards its doormat object, along the nearest axis. */
function doorSide(box: Box, world: World): "north" | "south" | "east" | "west" {
  const door = world.objects.find((o) => o.id === box.kind)?.position ?? { x: box.x, z: box.z + 1 };
  const dx = door.x - box.x;
  const dz = door.z - box.z;
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? "east" : "west";
  return dz > 0 ? "south" : "north";
}

/** A little building: walls, a pitched roof, a door and glowing windows. A few meshes each. */
function building(box: Box, world: World, colours: { walls: string; roof: string }): THREE.Group {
  const group = new THREE.Group();
  group.position.set(box.x, 0, box.z);
  // Build it facing south (+z), then turn it to face its door.
  const side = doorSide(box, world);
  const turned = side === "east" || side === "west";
  const width = (turned ? box.halfDepth : box.halfWidth) * 2;
  const depth = (turned ? box.halfWidth : box.halfDepth) * 2;
  group.rotation.y = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 }[side];

  const wallHeight = box.height * 0.62;
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(width, wallHeight, depth),
    new THREE.MeshStandardMaterial({ color: colours.walls, roughness: 0.85 }),
  );
  walls.position.y = wallHeight / 2;

  // A triangular prism for the roof: a three-sided cylinder laid along the building's width.
  // Starting the triangle a quarter turn round puts its point on top; its base is then half a
  // unit below the middle, and its point one unit above.
  const roofHeight = box.height - wallHeight;
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, width + 0.5, 3, 1, false, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: colours.roof, roughness: 0.8 }),
  );
  roof.rotation.z = Math.PI / 2;
  const rise = roofHeight / 1.5;
  roof.scale.set(rise, 1, (depth / 2 + 0.3) / Math.cos(Math.PI / 6));
  roof.position.y = wallHeight + rise * 0.5;

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.6, 0.08),
    new THREE.MeshStandardMaterial({ color: "#6b4a32", roughness: 0.8 }),
  );
  door.position.set(0, 0.8, depth / 2 + 0.02);

  const windowGeometry = new THREE.BoxGeometry(0.6, 0.55, 0.06);
  const windows = [-1, 1].map((x) => {
    const pane = new THREE.Mesh(windowGeometry, windowMaterial);
    pane.position.set(x * width * 0.3, wallHeight * 0.6, depth / 2 + 0.02);
    return pane;
  });
  group.add(walls, roof, door, ...windows);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return group;
}

/** A floating pin in the pet's colour: "it's in here". */
function marker(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: PET_COLOUR });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 10), material);
  head.position.y = 0.75;
  const point = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 12), material);
  point.rotation.x = Math.PI;
  point.position.y = 0.3;
  group.add(head, point);
  group.visible = false;
  return group;
}

/** Builds the scenery for a world. */
export function createScenery(world: World): Scenery {
  const group = new THREE.Group();
  const circles = world.obstacles.filter((o): o is Circle => o.shape === "circle");
  const boxes = world.obstacles.filter((o): o is Box => o.shape === "box");

  group.add(...trees(circles.filter((c) => c.kind === "tree")));
  group.add(bushes(circles.filter((c) => c.kind === "bush")));
  group.add(rocks(circles.filter((c) => c.kind === "rock")));

  const roofs = new Map<string, THREE.Vector3>();
  for (const box of boxes) {
    const colours =
      box.kind === "shed"
        ? { walls: "#a9774f", roof: "#5b6b7a" }
        : { walls: "#f3e3c3", roof: "#c0504d" };
    group.add(building(box, world, colours));
    roofs.set(box.kind, new THREE.Vector3(box.x, box.height + 0.6, box.z));
  }

  const pin = marker();
  group.add(pin);

  return {
    group,

    setNight(nightness) {
      windowMaterial.emissiveIntensity = nightness * 1.4;
    },

    showMarker(kind, elapsed) {
      const roof = kind ? roofs.get(kind) : undefined;
      pin.visible = roof !== undefined;
      if (!roof) return;
      pin.position.set(roof.x, roof.y + Math.sin(elapsed * 2) * 0.25, roof.z);
      pin.rotation.y = elapsed * 1.2;
    },

    roofOf(kind) {
      return roofs.get(kind)?.clone() ?? null;
    },
  };
}
