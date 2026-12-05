import type { WorldObject } from "@wubbo/brain";
import * as THREE from "three/webgpu";

// Placeholder art: every object is a few simple shapes. Real models come in M6.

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

function bowl(): THREE.Group {
  const group = new THREE.Group();
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.35, 0.3, 24), material("#f28c38"));
  dish.position.y = 0.15;
  const food = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24),
    material("#8a5a2b"),
  );
  food.position.y = 0.29;
  group.add(dish, food);
  return group;
}

/** The mat outside a building's door, where the pet goes in. */
function doormat(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.7), material("#b5773f"));
  mat.position.y = 0.02;
  group.add(mat);
  return group;
}

function ball(): THREE.Group {
  const group = new THREE.Group();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), material("#e5484d", 0.5));
  sphere.position.y = 0.3;
  group.add(sphere);
  return group;
}

function pond(): THREE.Group {
  const group = new THREE.Group();
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 40),
    new THREE.MeshStandardMaterial({ color: "#4aa8d8", roughness: 0.15, metalness: 0.1 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.03;
  water.receiveShadow = true;
  group.add(water);
  // The ring of stones: one batched mesh rather than one per stone.
  const stones = 14;
  const ring = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1),
    material("#a8a29e"),
    stones,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < stones; i++) {
    const angle = (i / stones) * Math.PI * 2;
    const size = 0.28 + (i % 3) * 0.06;
    dummy.position.set(Math.cos(angle) * 2.35, 0.1, Math.sin(angle) * 2.35);
    dummy.scale.set(size, size * 0.6, size);
    dummy.updateMatrix();
    ring.setMatrixAt(i, dummy.matrix);
  }
  group.add(withShadows(ring));
  return group;
}

/** The tree, plus two little birds that circle it (the pet's company). */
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
  for (const color of ["#4f8ef7", "#f7c948"]) {
    const bird = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), material(color, 0.6));
    bird.name = "bird";
    group.add(bird);
  }
  return withShadows(group);
}

/**
 * A little rowing boat: a red hull with a pointed bow, a plank seat and two oars. Its front is
 * +z. The scene moors it in the water by the shore, and rows it round the lake.
 */
function boat(): THREE.Group {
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

/** Art for each object, by its id. */
const BUILDERS: Readonly<Record<string, () => THREE.Group>> = {
  bowl,
  ball,
  pond,
  tree,
  boat,
  house: doormat,
};
/** Art for objects there are many of, by name: every cottage has a mat at its door. */
const BY_NAME: Readonly<Record<string, () => THREE.Group>> = {
  cottage: doormat,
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
