import {
  createRng,
  frameAt,
  randomBetween,
  type Obstacle,
  type Point,
  type Rng,
  type World,
} from "@wubbo/brain";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";
import { buildingsOf, WALL, type BuildingLayout } from "./buildings.ts";
import { createNearbyBatch, type NearbyBatch } from "./nearby-batch.ts";
import { groundMatrix, standOn, toVector } from "./planet-frame.ts";

/*
 * Everything in the world that isn't an object the pet uses, biome by biome: trees and bushes,
 * palms, cacti, snowy pines and rocks, and the town's cottages, drawn
 * from the world's obstacle list.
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
  /** The buildings, where they are and how big, so ones round the back can be hidden. */
  readonly buildings: readonly {
    readonly object: THREE.Object3D;
    readonly at: Point;
    readonly height: number;
    readonly reach: number;
  }[];
  /** Draws only the trees, bushes and rocks that can be seen from `eye` (on the planet). */
  refresh(eye: Point): void;

  /** Windows glow at night: 0 (day) to 1 (night). */
  setNight(nightness: number): void;
  /** The pet is inside this building (by its kind), or none: a marker floats over its roof. */
  setInside(buildingKind: string | null, elapsedSeconds: number): void;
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

/**
 * A batch of copies, one per item, drawn only near the camera: `place` poses `dummy` as on
 * flat ground (height, turn, size), and the copy is then stood on the planet at the item's
 * spot. `size` says how tall and wide each copy is, for hiding it once it's out of sight.
 */
function instanced<T>(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly T[],
  at: (item: T) => Point,
  size: (item: T) => { height: number; reach: number },
  place: (item: T, dummy: THREE.Object3D, index: number) => THREE.Color | null,
  /** Which way each copy faces (a compass bearing); south unless given. */
  facing: (item: T) => number = () => Math.PI,
): NearbyBatch {
  const dummy = new THREE.Object3D();
  const batchItems = items.map((item, i) => {
    dummy.position.set(0, 0, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    const colour = place(item, dummy, i);
    dummy.updateMatrix();
    const matrix = groundMatrix(at(item), facing(item), 0).multiply(dummy.matrix);
    return { at: at(item), matrix, colour, ...size(item) };
  });
  return createNearbyBatch(geometry, material, batchItems);
}

/** Trees: trunks, and leafy tops in two shapes (round and pine), all batched. */
function trees(circles: readonly Circle[]): NearbyBatch[] {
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
    ({ c }) => c.at,
    ({ c }) => ({ height: c.height, reach: c.height * 0.3 }),
    ({ c }, dummy) => {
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
    ({ c }) => c.at,
    ({ c }) => ({ height: c.height, reach: c.height * 0.3 }),
    ({ c, turn }, dummy) => {
      const size = c.height * 0.32;
      dummy.position.set(0, c.height * 0.62, 0);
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
    ({ c }) => c.at,
    ({ c }) => ({ height: c.height, reach: c.height * 0.3 }),
    ({ c, turn }, dummy) => {
      dummy.position.set(0, c.height * 0.3, 0);
      dummy.rotation.y = turn;
      dummy.scale.set(c.height * 0.22, c.height * 0.85, c.height * 0.22);
      return shade(rng, "#2f7d4a", 1);
    },
  );
  return [trunks, round, pines];
}

function bushes(circles: readonly Circle[]): NearbyBatch {
  const rng = createRng(11);
  return instanced(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 }),
    circles,
    (c) => c.at,
    (c) => ({ height: c.height, reach: c.radius * 1.2 }),
    (c, dummy) => {
      dummy.position.set(0, c.height * 0.4, 0);
      dummy.rotation.y = rng.next() * Math.PI * 2;
      dummy.scale.set(c.radius * 1.15, c.height * 0.6, c.radius * 1.15);
      return shade(rng, "#4f9d3a", 1);
    },
  );
}

function rocks(circles: readonly Circle[]): NearbyBatch {
  const rng = createRng(13);
  return instanced(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 }),
    circles,
    (c) => c.at,
    (c) => ({ height: c.height, reach: c.radius * 1.2 }),
    (c, dummy) => {
      dummy.position.set(0, c.height * 0.3, 0);
      dummy.rotation.set(rng.next() * 3, rng.next() * 3, rng.next() * 3);
      dummy.scale.set(c.radius, c.height * 0.7, c.radius);
      return shade(rng, "#9ca3af", 0.6);
    },
  );
}

/** Shared interior furniture materials. */
const wood = new THREE.MeshStandardMaterial({ color: "#8b6a4e", roughness: 0.85 });

/** A little table for a cottage: a top on four legs, merged into one mesh. */
function table(): THREE.Mesh {
  const parts = [new THREE.BoxGeometry(1, 0.08, 0.7).translate(0, 0.72, 0)];
  for (const [x, z] of [
    [-0.42, -0.28],
    [0.42, -0.28],
    [-0.42, 0.28],
    [0.42, 0.28],
  ] as const) {
    parts.push(new THREE.BoxGeometry(0.08, 0.72, 0.08).translate(x, 0.36, z));
  }
  return new THREE.Mesh(mergeGeometries(parts), wood);
}

interface BuildingMeshes {
  readonly group: THREE.Group;
}

/** A building's outside: walls, roof and door, as meshes in its own frame (door towards +z). */
interface Shell {
  readonly parts: readonly THREE.Object3D[];
}

/** Plain boxes and other shapes merged into one mesh need matching attributes: no index. */
const loose = (geometry: THREE.BufferGeometry) =>
  geometry.index ? geometry.toNonIndexed() : geometry;

/**
 * A cottage: plastered walls with a doorway and a door standing open, windows either side
 * that glow at night, and a pitched roof.
 */
function houseShell(
  layout: BuildingLayout,
  height: number,
  colours: { walls: string; roof: string },
): Shell {
  const { width, depth, wallHeight, doorway } = layout;
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = WALL / 2;
  const frontPiece = (halfW - doorway / 2) / 2;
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
    new THREE.BoxGeometry(doorway, wallHeight - doorHeight, WALL).translate(
      0,
      (wallHeight + doorHeight) / 2,
      halfD - t,
    ),
  ];
  const walls = new THREE.Mesh(
    mergeGeometries(pieces),
    new THREE.MeshStandardMaterial({ color: colours.walls, roughness: 0.85 }),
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
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorHeight, doorway * 0.9), wood);
  door.position.set(-doorway / 2 - 0.05, doorHeight / 2, halfD + doorway * 0.45);

  const windowGeometry = new THREE.BoxGeometry(0.6, 0.55, 0.06);
  const windows = [-1, 1].map((x) => {
    const pane = new THREE.Mesh(windowGeometry, windowMaterial);
    pane.position.set(x * (halfW - frontPiece), wallHeight * 0.6, halfD + 0.01);
    return pane;
  });
  return { parts: [walls, roof, door, ...windows] };
}

/**
 * The castle: stone walls (the same pieces as a cottage's, so walking in works the same), a
 * walkway of battlements round the top, a round tower at each corner with a pointed slate
 * roof, arrow-slit windows that glow at night, a big open door, and a flag on the tallest
 * tower.
 */
function castleShell(layout: BuildingLayout, height: number): Shell {
  const stone = new THREE.MeshStandardMaterial({ color: "#a3a7ad", roughness: 0.95 });
  const darkStone = new THREE.MeshStandardMaterial({ color: "#8a8f96", roughness: 0.95 });
  const slate = new THREE.MeshStandardMaterial({ color: "#3d4f7a", roughness: 0.8 });
  const { width, depth, doorway } = layout;
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = WALL / 2;
  // The castle is all wall: no pitched roof, so the walls stand nearly its full height (the
  // same as its layout's, so what's drawn is what's solid).
  const { wallHeight } = layout;
  const frontPiece = (halfW - doorway / 2) / 2;
  const doorHeight = 2.4;
  const y = wallHeight / 2;
  const walls = new THREE.Mesh(
    mergeGeometries([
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
      new THREE.BoxGeometry(doorway, wallHeight - doorHeight, WALL).translate(
        0,
        (wallHeight + doorHeight) / 2,
        halfD - t,
      ),
    ]),
    stone,
  );
  // A flat stone roof just under the battlements, so it reads as solid from above.
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width - WALL, 0.2, depth - WALL).translate(0, wallHeight - 0.4, 0),
    darkStone,
  );

  // Battlements: a merlon every metre or so along each wall's top.
  const merlons: THREE.BufferGeometry[] = [];
  const along = (length: number, place: (offset: number) => [number, number]) => {
    const count = Math.max(2, Math.floor(length / 1.1));
    for (let i = 0; i < count; i++) {
      const [x, z] = place(-length / 2 + (i + 0.5) * (length / count));
      merlons.push(new THREE.BoxGeometry(0.5, 0.6, 0.5).translate(x, wallHeight + 0.3, z));
    }
  };
  along(width, (o) => [o, -halfD + t]);
  along(width, (o) => [o, halfD - t]);
  along(depth, (o) => [-halfW + t, o]);
  along(depth, (o) => [halfW - t, o]);
  const battlements = new THREE.Mesh(mergeGeometries(merlons), stone);

  // Towers at the corners, a little taller than the walls, each with a pointed slate roof.
  const towerHeight = height * 1.05;
  const towers: THREE.Object3D[] = [];
  for (const [x, z] of [
    [-halfW, -halfD],
    [halfW, -halfD],
    [-halfW, halfD],
    [halfW, halfD],
  ] as const) {
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, towerHeight, 12).translate(x, towerHeight / 2, z),
      stone,
    );
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 2.2, 12).translate(x, towerHeight + 1.1, z),
      slate,
    );
    towers.push(tower, cap);
  }
  // A flag on the back left tower.
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6).translate(-halfW, towerHeight + 2.9, -halfD),
    wood,
  );
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.55, 0.04).translate(-halfW + 0.47, towerHeight + 3.4, -halfD),
    new THREE.MeshStandardMaterial({ color: "#e5484d", roughness: 0.7 }),
  );

  // The big door, standing open, and narrow windows high up on the front and sides.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, doorHeight, doorway * 0.95), wood);
  door.position.set(-doorway / 2 - 0.07, doorHeight / 2, halfD + doorway * 0.47);
  const slit = new THREE.BoxGeometry(0.22, 0.9, 0.06);
  const windows: THREE.Object3D[] = [];
  for (const x of [-halfW + frontPiece, halfW - frontPiece]) {
    const pane = new THREE.Mesh(slit, windowMaterial);
    pane.position.set(x, wallHeight * 0.62, halfD + 0.01);
    windows.push(pane);
  }
  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(slit, windowMaterial);
    pane.position.set(side * (halfW + 0.01), wallHeight * 0.62, 0);
    pane.rotation.y = Math.PI / 2;
    windows.push(pane);
  }
  return { parts: [walls, roof, battlements, ...towers, pole, flag, door, ...windows] };
}

/**
 * Bakes a building's parts into two meshes: everything solid as one mesh coloured per vertex
 * (from each part's own material), and the windows as another (they glow at night). Two draw
 * calls a building, however many parts it has.
 */
function baked(parts: readonly THREE.Object3D[]): THREE.Mesh[] {
  const holder = new THREE.Group();
  holder.add(...parts);
  holder.updateMatrixWorld(true);
  const solid: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  holder.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material: unknown = child.material;
    const colour = material instanceof THREE.MeshStandardMaterial ? material.color : null;
    // Just where and which way each corner faces: merged geometries must match.
    const source = loose(child.geometry as THREE.BufferGeometry).clone();
    const geometry = new THREE.BufferGeometry();
    for (const name of ["position", "normal"]) {
      const attribute = source.getAttribute(name);
      geometry.setAttribute(name, attribute);
    }
    geometry.applyMatrix4(child.matrixWorld);
    if (material === windowMaterial) {
      panes.push(geometry);
      return;
    }
    const count = geometry.getAttribute("position").count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colours.set([colour?.r ?? 1, colour?.g ?? 1, colour?.b ?? 1], i * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    solid.push(geometry);
  });
  const meshes = [
    new THREE.Mesh(
      mergeGeometries(solid),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    ),
  ];
  if (panes.length > 0) meshes.push(new THREE.Mesh(mergeGeometries(panes), windowMaterial));
  return meshes;
}

/**
 * A building you can walk into: walls with a doorway, a roof, windows, a floor, and a little
 * table inside.
 */
function building(
  layout: BuildingLayout,
  height: number,
  colours: { walls: string; roof: string },
): BuildingMeshes {
  const group = new THREE.Group();
  toVector(layout.at, group.position);
  standOn(layout.at, layout.facing, group.quaternion);
  const { width, depth } = layout;
  const halfD = depth / 2;
  const shell =
    layout.kind === "castle" ? castleShell(layout, height) : houseShell(layout, height, colours);

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(width - WALL, 0.04, depth - WALL).translate(0, 0.02, 0),
    wood,
  );
  // A footing under the floor: the ground curves away beneath the building's corners (the
  // planet is round), and this fills the gap like a foundation.
  const footing = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.1, 0.8, depth + 0.1).translate(0, -0.4, 0),
    new THREE.MeshStandardMaterial({ color: "#8b6a4e", roughness: 0.95 }),
  );
  // A little table inside, against the back wall.
  const furniture = table();
  furniture.position.set(0, 0, -halfD + 0.8);

  for (const mesh of baked([...shell.parts, floor, furniture, footing])) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return { group };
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

/** Palms on the beach: a leaning trunk and a crown of drooping leaves. */
function palms(circles: readonly Circle[]): NearbyBatch[] {
  const rng = createRng(19);
  const looks = circles.map((c) => ({ c, lean: rng.next() * 0.2, turn: rng.next() * Math.PI * 2 }));
  const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.2, 1, 6);
  trunkGeometry.translate(0, 0.5, 0);
  const trunks = instanced(
    trunkGeometry,
    new THREE.MeshStandardMaterial({ color: "#a87a4d", roughness: 0.9 }),
    looks,
    ({ c }) => c.at,
    ({ c }) => ({ height: c.height, reach: 2.5 }),
    ({ c, lean, turn }, dummy) => {
      dummy.rotation.set(0, turn, lean, "YXZ");
      dummy.scale.set(1, c.height, 1);
      return null;
    },
  );
  // Six leaves, each a long flat cone pointing out and drooping, round the top.
  const leaves = [0, 1, 2, 3, 4, 5].map((k) => {
    const leaf = new THREE.ConeGeometry(0.28, 2.4, 4);
    leaf.rotateZ(-Math.PI / 2 - 0.35); // out along +x, tipped down
    leaf.scale(1, 0.35, 1);
    leaf.translate(1.05, -0.3, 0);
    leaf.rotateY((k / 6) * Math.PI * 2);
    return leaf;
  });
  const crowns = instanced(
    mergeGeometries(leaves),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8 }),
    looks,
    ({ c }) => c.at,
    ({ c }) => ({ height: c.height, reach: 2.5 }),
    ({ c, lean, turn }, dummy) => {
      // At the top of the leaning trunk.
      dummy.rotation.set(0, turn, lean, "YXZ");
      dummy.position.set(0, c.height, 0).applyEuler(dummy.rotation);
      return shade(rng, "#3fa34d", 1);
    },
  );
  return [trunks, crowns];
}

/** Cacti in the desert: a column with an arm or two. */
function cacti(circles: readonly Circle[]): NearbyBatch {
  const rng = createRng(23);
  // Modelled 2 m tall, then scaled to each one's height.
  const parts = [
    new THREE.CylinderGeometry(0.26, 0.3, 2, 7).translate(0, 1, 0),
    new THREE.CylinderGeometry(0.15, 0.15, 0.45, 6).rotateZ(Math.PI / 2).translate(0.42, 0.9, 0),
    new THREE.CylinderGeometry(0.15, 0.15, 0.6, 6).translate(0.6, 1.15, 0),
    new THREE.CylinderGeometry(0.13, 0.13, 0.35, 6).rotateZ(Math.PI / 2).translate(-0.36, 1.25, 0),
    new THREE.CylinderGeometry(0.13, 0.13, 0.45, 6).translate(-0.5, 1.45, 0),
  ];
  return instanced(
    mergeGeometries(parts),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.75 }),
    circles,
    (c) => c.at,
    (c) => ({ height: c.height, reach: 1 }),
    (c, dummy) => {
      dummy.rotation.y = rng.next() * Math.PI * 2;
      dummy.scale.setScalar(c.height / 2);
      return shade(rng, "#5f9e4a", 1);
    },
  );
}

/** Snowy pines: two tiers of dark needles with snow on top of each, and a short trunk. */
function snowPines(circles: readonly Circle[]): NearbyBatch[] {
  const rng = createRng(29);
  // Modelled 1 m tall, then scaled to each one's height.
  const cone = (radius: number, height: number, middle: number) =>
    new THREE.ConeGeometry(radius, height, 7).translate(0, middle, 0);
  const pieces = (geometry: THREE.BufferGeometry, colour: string, rough = 0.85) =>
    instanced(
      geometry,
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: rough }),
      circles,
      (c) => c.at,
      (c) => ({ height: c.height, reach: c.height * 0.35 }),
      (c, dummy) => {
        dummy.scale.setScalar(c.height);
        return shade(rng, colour, 0.6);
      },
    );
  return [
    pieces(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 5).translate(0, 0.1, 0), "#6b4a32"),
    pieces(mergeGeometries([cone(0.32, 0.55, 0.425), cone(0.24, 0.45, 0.675)]), "#2f5d46"),
    pieces(mergeGeometries([cone(0.14, 0.22, 0.6), cone(0.12, 0.22, 0.81)]), "#f4f8fc", 0.6),
  ];
}

/** Each cottage's walls and roof, picked in turn. */
const WALL_COLOURS = ["#f6e7c8", "#f3d1c4", "#d7e8f4", "#e3f0d0", "#f7f0d9"];
const ROOF_COLOURS = ["#c0504d", "#a8553a", "#5b7aa8", "#6b8f4e", "#8a5a9e"];

/** Builds the scenery for a world. */
export function createScenery(world: World): Scenery {
  const group = new THREE.Group();
  const circles = world.obstacles.filter((o): o is Circle => o.shape === "circle");
  const boxes = world.obstacles.filter((o): o is Box => o.shape === "box");

  const batches = [
    ...trees(circles.filter((c) => c.kind === "tree")),
    bushes(circles.filter((c) => c.kind === "bush")),
    rocks(circles.filter((c) => c.kind === "rock")),
    ...palms(circles.filter((c) => c.kind === "palm")),
    cacti(circles.filter((c) => c.kind === "cactus")),
    ...snowPines(circles.filter((c) => c.kind === "snowpine")),
  ];
  for (const batch of batches) group.add(batch.mesh);

  /** Where the marker goes over each building: its spot and the height of its roof. */
  const roofs = new Map<string, { at: Point; top: number }>();
  const buildingObjects: Scenery["buildings"][number][] = [];
  for (const [index, layout] of buildingsOf(world).entries()) {
    const box = boxes.find((b) => b.kind === layout.kind);
    if (!box) continue;
    const colours = {
      walls: WALL_COLOURS[index % WALL_COLOURS.length] ?? "#f6e7c8",
      roof: ROOF_COLOURS[(index * 3) % ROOF_COLOURS.length] ?? "#c0504d",
    };
    const meshes = building(layout, box.height, colours);
    group.add(meshes.group);
    buildingObjects.push({
      object: meshes.group,
      at: box.at,
      height: box.height,
      reach: Math.hypot(box.halfWidth, box.halfDepth),
    });
    roofs.set(layout.kind, { at: box.at, top: box.height + 0.6 });
  }

  const pin = marker();
  group.add(pin);
  const pinUp = new THREE.Vector3();

  return {
    group,
    buildings: buildingObjects,

    refresh(eye) {
      for (const batch of batches) batch.refresh(eye);
    },

    setNight(nightness) {
      windowMaterial.emissiveIntensity = nightness * 1.4;
    },

    setInside(kind, elapsed) {
      const inside = kind ? roofs.get(kind) : undefined;
      pin.visible = inside !== undefined;
      if (!inside) return;
      // Bobbing over the roof, upright on the planet, slowly turning.
      const up = toVector(frameAt(inside.at).up, pinUp);
      toVector(inside.at, pin.position).addScaledVector(
        up,
        inside.top + Math.sin(elapsed * 2) * 0.25,
      );
      standOn(inside.at, elapsed * 1.2, pin.quaternion);
    },
  };
}
