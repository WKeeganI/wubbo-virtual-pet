import { createRng, randomBetween, type Obstacle, type Rng, type World } from "@wubbo/brain";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";
import { buildingsOf, DOORWAY, WALL, type BuildingLayout } from "./buildings.ts";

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
  /**
   * The pet is inside this building (by its kind), or none. With `lookIn` the roof lifts
   * away so you can see in from above; otherwise a marker floats over the roof.
   */
  setInside(buildingKind: string | null, lookIn: boolean, elapsedSeconds: number): void;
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

/** Shared interior furniture materials. */
const bedRim = new THREE.MeshStandardMaterial({ color: "#9b7fd1", roughness: 0.8 });
const bedCushion = new THREE.MeshStandardMaterial({ color: "#d9ccf5", roughness: 0.9 });
const wood = new THREE.MeshStandardMaterial({ color: "#8b6a4e", roughness: 0.85 });

/** The pet's bed (the same one as ever): a soft rim around a cushion. */
function bed(): THREE.Group {
  const group = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.24, 10, 24), bedRim);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.24;
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.2, 24), bedCushion);
  cushion.position.y = 0.1;
  group.add(rim, cushion);
  return group;
}

/** A workbench for the shed: a top on four legs, merged into one mesh. */
function workbench(): THREE.Mesh {
  const parts = [new THREE.BoxGeometry(1.6, 0.1, 0.7).translate(0, 0.85, 0)];
  for (const [x, z] of [
    [-0.7, -0.28],
    [0.7, -0.28],
    [-0.7, 0.28],
    [0.7, 0.28],
  ] as const) {
    parts.push(new THREE.BoxGeometry(0.1, 0.85, 0.1).translate(x, 0.425, z));
  }
  return new THREE.Mesh(mergeGeometries(parts), wood);
}

interface BuildingMeshes {
  readonly group: THREE.Group;
  /** Lifted away so you can look in from above. */
  readonly roof: THREE.Object3D;
  /** A warm lamp inside that comes on at night (the house only). */
  readonly lamp: THREE.PointLight | null;
}

/**
 * A little building you can see into: walls with an open doorway (merged into one mesh), a
 * pitched roof that can be lifted off, windows that glow at night, and what's inside (the
 * bed in the house, a workbench in the shed). Drawn facing south, then turned to its door.
 */
function building(
  layout: BuildingLayout,
  height: number,
  colours: { walls: string; roof: string },
): BuildingMeshes {
  const group = new THREE.Group();
  group.position.set(layout.centre.x, 0, layout.centre.z);
  group.rotation.y = layout.turn;
  const { width, depth, wallHeight } = layout;
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = WALL / 2;
  const frontPiece = (halfW - DOORWAY / 2) / 2;
  const doorHeight = Math.min(1.9, wallHeight - 0.15);

  // Walls in the building's own frame, the same pieces as layOutBuilding's, plus the bit
  // over the doorway. One merged mesh: a single draw call for the whole shell.
  const y = wallHeight / 2;
  const pieces = [
    new THREE.BoxGeometry(width, wallHeight, WALL).translate(0, y, -halfD + t),
    new THREE.BoxGeometry(WALL, wallHeight, depth).translate(-halfW + t, y, 0),
    new THREE.BoxGeometry(WALL, wallHeight, depth).translate(halfW - t, y, 0),
    new THREE.BoxGeometry(frontPiece * 2, wallHeight, WALL).translate(
      -halfW + frontPiece,
      y,
      halfD - t,
    ),
    new THREE.BoxGeometry(frontPiece * 2, wallHeight, WALL).translate(
      halfW - frontPiece,
      y,
      halfD - t,
    ),
    new THREE.BoxGeometry(DOORWAY, wallHeight - doorHeight, WALL).translate(
      0,
      (wallHeight + doorHeight) / 2,
      halfD - t,
    ),
  ];
  const walls = new THREE.Mesh(
    mergeGeometries(pieces),
    new THREE.MeshStandardMaterial({ color: colours.walls, roughness: 0.85 }),
  );
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(width - WALL, 0.04, depth - WALL).translate(0, 0.02, 0),
    wood,
  );

  // A triangular prism for the roof: a three-sided cylinder laid along the building's width.
  // Starting the triangle a quarter turn round puts its point on top; its base is then half a
  // unit below the middle, and its point one unit above.
  const roofHeight = height - wallHeight;
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, width + 0.5, 3, 1, false, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: colours.roof, roughness: 0.8 }),
  );
  roof.rotation.z = Math.PI / 2;
  const rise = roofHeight / 1.5;
  roof.scale.set(rise, 1, (depth / 2 + 0.3) / Math.cos(Math.PI / 6));
  roof.position.y = wallHeight + rise * 0.5;

  // The door, standing open against the front wall beside the doorway.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorHeight, DOORWAY * 0.9), wood);
  door.position.set(-DOORWAY / 2 - 0.05, doorHeight / 2, halfD + DOORWAY * 0.45);

  const windowGeometry = new THREE.BoxGeometry(0.6, 0.55, 0.06);
  const windows = [-1, 1].map((x) => {
    const pane = new THREE.Mesh(windowGeometry, windowMaterial);
    pane.position.set(x * (halfW - frontPiece), wallHeight * 0.6, halfD + 0.01);
    return pane;
  });

  // What's inside, against the back wall.
  const furniture = layout.kind === "house" ? bed() : workbench();
  furniture.position.set(0, 0, -halfD + (layout.kind === "house" ? 1.3 : 0.6));

  group.add(walls, floor, roof, door, ...windows, furniture);

  // A warm lamp in the house, so you can see the pet asleep at night. One light, no shadows:
  // cheap. It's switched on and off with the night (setNight).
  let lamp: THREE.PointLight | null = null;
  if (layout.kind === "house") {
    lamp = new THREE.PointLight("#ffc98a", 0, 7, 2);
    lamp.position.set(0, wallHeight - 0.3, -halfD + 1.6);
    group.add(lamp);
  }
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return { group, roof, lamp };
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

  const roofs = new Map<string, { top: THREE.Vector3; roof: THREE.Object3D }>();
  const lamps: THREE.PointLight[] = [];
  for (const layout of buildingsOf(world)) {
    const box = boxes.find((b) => b.kind === layout.kind);
    if (!box) continue;
    const colours =
      layout.kind === "shed"
        ? { walls: "#a9774f", roof: "#5b6b7a" }
        : { walls: "#f3e3c3", roof: "#c0504d" };
    const meshes = building(layout, box.height, colours);
    group.add(meshes.group);
    if (meshes.lamp) lamps.push(meshes.lamp);
    roofs.set(layout.kind, {
      top: new THREE.Vector3(box.x, box.height + 0.6, box.z),
      roof: meshes.roof,
    });
  }

  const pin = marker();
  group.add(pin);

  return {
    group,

    setNight(nightness) {
      windowMaterial.emissiveIntensity = nightness * 1.4;
      // Only the brightness changes: adding or removing a light would make the renderer
      // rebuild its shaders, a stutter at every dusk and dawn.
      for (const lamp of lamps) lamp.intensity = nightness * 6;
    },

    setInside(kind, lookIn, elapsed) {
      for (const [k, { roof }] of roofs) roof.visible = !(lookIn && k === kind);
      const inside = kind ? roofs.get(kind) : undefined;
      // With the roof lifted the pet's in plain view: the marker would only get in the way.
      pin.visible = inside !== undefined && !lookIn;
      if (!inside) return;
      pin.position.set(inside.top.x, inside.top.y + Math.sin(elapsed * 2) * 0.25, inside.top.z);
      pin.rotation.y = elapsed * 1.2;
    },
  };
}
