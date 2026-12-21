import type { WorldObject } from "@wubbo/brain";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

// Simple art: every object is a few simple shapes, merged where it can be.

const material = (color: string, roughness = 0.8) =>
  new THREE.MeshStandardMaterial({ color, roughness });

function withShadows<T extends THREE.Object3D>(object: T): T {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return object;
}

/** The mat outside a building's door, where the pet goes in. */
function doormat(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.7), material("#b5773f"));
  mat.position.y = 0.02;
  group.add(mat);
  return group;
}

/**
 * A round pool of water ringed with stones: a spring, a hot spring or an oasis, by size and
 * colour.
 */
function pool(radius: number, water: string): THREE.Group {
  const group = new THREE.Group();
  const surface = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 32),
    new THREE.MeshStandardMaterial({ color: water, roughness: 0.15, metalness: 0.1 }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = 0.03;
  surface.receiveShadow = true;
  group.add(surface);
  // The ring of stones: one batched mesh rather than one per stone.
  const stones = Math.round(radius * 6);
  const ring = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1),
    material("#a8a29e"),
    stones,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < stones; i++) {
    const angle = (i / stones) * Math.PI * 2;
    const size = 0.22 + (i % 3) * 0.05;
    dummy.position.set(Math.cos(angle) * (radius + 0.15), 0.08, Math.sin(angle) * (radius + 0.15));
    dummy.scale.set(size, size * 0.6, size);
    dummy.updateMatrix();
    ring.setMatrixAt(i, dummy.matrix);
  }
  group.add(withShadows(ring));
  return group;
}

const spring = () => pool(1.4, "#4aa8d8");
/** A hot spring in the snow: milky turquoise water and a wisp of steam. */
function hotSpring(): THREE.Group {
  const group = pool(1.5, "#5fd0c8");
  const steam = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.55,
    roughness: 1,
  });
  for (const [x, y, z, r] of [
    [0.2, 0.6, 0.1, 0.35],
    [-0.3, 1.1, -0.1, 0.28],
    [0.1, 1.55, 0.2, 0.22],
  ] as const) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), steam);
    puff.position.set(x, y, z);
    puff.name = "steam";
    group.add(puff);
  }
  return group;
}
/** An oasis: a pool with two little palms leaning over it. */
function oasis(): THREE.Group {
  const group = pool(2, "#3fa9d6");
  for (const [x, z, lean] of [
    [1.9, 0.6, -0.25],
    [-1.6, -1.2, 0.2],
  ] as const) {
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 3, 6), material("#a87a4d"));
    trunk.position.y = 1.5;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1, 0.5, 6), material("#3fa34d"));
    crown.position.y = 3.1;
    palm.add(trunk, crown);
    palm.position.set(x, 0, z);
    palm.rotation.z = lean;
    group.add(palm);
  }
  return group;
}

/** Copies of a shape coloured by vertex, merged into one mesh: one draw call however many. */
function merged(parts: readonly { geometry: THREE.BufferGeometry; colour: string }[]): THREE.Mesh {
  const geometries = parts.map(({ geometry, colour }) => {
    const loose = geometry.index ? geometry.toNonIndexed() : geometry;
    const tint = new THREE.Color(colour);
    const count = loose.getAttribute("position").count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
    loose.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    loose.deleteAttribute("uv");
    return loose;
  });
  return new THREE.Mesh(
    mergeGeometries(geometries),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
  );
}

/** A berry bush: a round green bush dotted with red berries. One mesh. */
function berryBush(): THREE.Group {
  const parts: { geometry: THREE.BufferGeometry; colour: string }[] = [
    {
      geometry: new THREE.IcosahedronGeometry(0.6, 1).scale(1, 0.8, 1).translate(0, 0.5, 0),
      colour: "#3f8f3f",
    },
  ];
  for (let i = 0; i < 10; i++) {
    const angle = i * 2.4;
    const up = 0.3 + (i % 4) * 0.15;
    const out = Math.sqrt(Math.max(0, 0.36 - (up - 0.5) ** 2 * 1.5)) + 0.03;
    parts.push({
      geometry: new THREE.SphereGeometry(0.07, 6, 4).translate(
        Math.cos(angle) * out,
        up,
        Math.sin(angle) * out,
      ),
      colour: "#d62f4b",
    });
  }
  const group = new THREE.Group();
  group.add(merged(parts));
  return group;
}

/** Cactus fruit: a round barrel cactus topped with pink fruit. One mesh. */
function cactusFruit(): THREE.Group {
  const parts: { geometry: THREE.BufferGeometry; colour: string }[] = [
    {
      geometry: new THREE.SphereGeometry(0.45, 10, 8).scale(1, 1.2, 1).translate(0, 0.5, 0),
      colour: "#5f9e4a",
    },
  ];
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    parts.push({
      geometry: new THREE.SphereGeometry(0.1, 6, 5).translate(
        Math.cos(angle) * 0.18,
        1.02,
        Math.sin(angle) * 0.18,
      ),
      colour: "#e85a9a",
    });
  }
  const group = new THREE.Group();
  group.add(merged(parts));
  return group;
}

/** A shade of `colour` mixed towards `towards` by `amount` (0 to 1). */
function shade(colour: string, towards: string, amount: number): string {
  return `#${new THREE.Color(colour).lerp(new THREE.Color(towards), amount).getHexString()}`;
}

/**
 * A little bird, its front (+z) the way it flies: a round body with a paler belly, a head
 * with a beak and two eyes, and a tail, all one mesh, and its wings (named "wings"), a second
 * mesh the scene flaps by flipping it up and down (scale.y from 1 to -1). Two draws a bird.
 */
export function createBird(colour: string): THREE.Group {
  const group = new THREE.Group();
  const body = merged([
    { geometry: new THREE.SphereGeometry(0.13, 10, 8).scale(0.9, 0.85, 1.25), colour },
    {
      geometry: new THREE.SphereGeometry(0.1, 8, 6)
        .scale(0.85, 0.75, 1.1)
        .translate(0, -0.04, 0.03),
      colour: shade(colour, "#fff8e7", 0.65),
    },
    { geometry: new THREE.SphereGeometry(0.085, 10, 8).translate(0, 0.08, 0.13), colour },
    {
      geometry: new THREE.ConeGeometry(0.028, 0.07, 6)
        .rotateX(Math.PI / 2)
        .translate(0, 0.07, 0.235),
      colour: "#f4a259",
    },
    ...[-1, 1].map((side) => ({
      geometry: new THREE.SphereGeometry(0.016, 6, 4).translate(side * 0.052, 0.1, 0.19),
      colour: "#1f2933",
    })),
    {
      geometry: new THREE.ConeGeometry(0.06, 0.16, 4)
        .rotateX(-Math.PI / 2)
        .scale(1, 0.35, 1)
        .translate(0, 0.03, -0.2),
      colour: shade(colour, "#000000", 0.25),
    },
  ]);
  body.name = "body";
  // Each wing a flat oval out from the shoulder, its tip tipped up: flipping the pair through
  // scale.y swings the tips from up to down and back, a flap.
  const wings = merged(
    [-1, 1].map((side) => ({
      geometry: new THREE.SphereGeometry(0.1, 8, 4)
        .scale(1.1, 0.15, 0.6)
        .translate(side * 0.13, 0.02, -0.01)
        .rotateZ(side * 0.35),
      colour: shade(colour, "#000000", 0.12),
    })),
  );
  // Flipped, its faces turn round: draw both sides.
  if (wings.material instanceof THREE.MeshStandardMaterial) wings.material.side = THREE.DoubleSide;
  wings.name = "wings";
  group.add(body, wings);
  group.scale.setScalar(1.25);
  return group;
}

/** A bird tree: a leafy tree with two little birds that circle it (the pet's company). */
function tree(): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.4, 12), material("#7c5a3a"));
  trunk.position.y = 1.2;
  group.add(trunk);
  const leaves = material("#3f9b4f");
  for (const [x, y, z, r] of [
    [0, 3, 0, 1.4],
    [0.9, 2.6, 0.3, 1],
    [-0.8, 2.7, -0.4, 1.05],
    [0.1, 3.7, -0.2, 0.9],
  ] as const) {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaves);
    blob.position.set(x, y, z);
    group.add(blob);
  }
  for (const colour of ["#4f8ef7", "#f7c948"]) {
    const bird = createBird(colour);
    bird.name = "bird";
    group.add(bird);
  }
  return withShadows(group);
}

/**
 * The pet's little rowing boat: a red hull with a pointed bow, a plank seat and two oars. Its
 * front is +z. It pops into the water when the pet goes rowing, and the scene rows it round
 * the lake (garden-scene.ts).
 */
export function createBoat(): THREE.Group {
  const group = new THREE.Group();
  const hullGeometry = new THREE.BoxGeometry(0.9, 0.32, 2);
  // Pinch the front corners together into a bow.
  const corners = hullGeometry.getAttribute("position");
  for (let i = 0; i < corners.count; i++) {
    if (corners.getZ(i) > 0) corners.setX(i, corners.getX(i) * 0.15);
  }
  hullGeometry.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeometry, material("#c0504d", 0.7));
  hull.position.y = 0.1;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.3), material("#8b6a4e"));
  seat.position.set(0, 0.28, -0.2);
  group.add(hull, seat);
  for (const side of [-1, 1]) {
    const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), material("#a87a4d"));
    oar.name = "oar";
    // Shipped: lying along the sides. The scene swings them out to row (garden-scene.ts).
    oar.rotation.set(Math.PI / 2, 0, 0);
    oar.position.set(side * 0.3, 0.3, -0.1);
    group.add(oar);
  }
  return group;
}

function unknownObject(): THREE.Group {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), material("#cccccc"));
  box.position.y = 0.4;
  group.add(box);
  return group;
}

/** Art for each one-of-a-kind object, by its id (none yet: buildings have a doormat, by name). */
const BUILDERS: Readonly<Record<string, () => THREE.Group>> = {};
/**
 * Art for objects there are many of, by name: a mat at every cottage's door, and the wild
 * things scattered over the planet.
 */
const BY_NAME: Readonly<Record<string, () => THREE.Group>> = {
  cottage: doormat,
  castle: doormat,
  "berry bush": berryBush,
  "cactus fruit": cactusFruit,
  spring,
  "hot spring": hotSpring,
  oasis,
  "bird tree": tree,
};

/** Whether an object has art of its own, rather than the grey placeholder box. */
export function hasArt(object: Pick<WorldObject, "id" | "name">): boolean {
  return object.id in BUILDERS || object.name in BY_NAME;
}

/** Builds the mesh for a world object, or a grey box for objects without art yet. */
export function createObjectMesh(object: WorldObject): THREE.Group {
  const build = BUILDERS[object.id] ?? BY_NAME[object.name] ?? unknownObject;
  const group = withShadows(build());
  group.name = object.id;
  return group;
}
