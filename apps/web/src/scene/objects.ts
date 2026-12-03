import { createRng, islandRadius, randomBetween, type World, type WorldObject } from "@wubbo/brain";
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

function unknownObject(): THREE.Group {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), material("#cccccc"));
  box.position.y = 0.4;
  group.add(box);
  return group;
}

const BUILDERS: Readonly<Record<string, () => THREE.Group>> = {
  bowl,
  ball,
  pond,
  tree,
  house: doormat,
  shed: doormat,
};

/** Builds the mesh for a world object, or a grey box for objects without art yet. */
export function createObjectMesh(object: WorldObject): THREE.Group {
  const build = BUILDERS[object.id] ?? unknownObject;
  const group = withShadows(build());
  group.position.set(object.position.x, 0, object.position.z);
  group.name = object.id;
  return group;
}

/** The island the garden sits on: grass on top, earth underneath. */
export function createIsland(world: World): THREE.Group {
  const group = new THREE.Group();
  const radius = islandRadius(world);
  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.6, 64),
    material("#7ec86a"),
  );
  grass.position.y = -0.3;
  grass.receiveShadow = true;
  const earth = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.55, 4, 64),
    material("#8b6a4e"),
  );
  earth.position.y = -2.6;
  group.add(grass, earth);

  // Flowers and pebbles in fixed spots (seeded, so the garden looks the same every visit),
  // two batched meshes in all, kept off paths and away from what the pet uses.
  const rng = createRng(2026);
  const flowerColours = ["#ffffff", "#ffd166", "#ef476f", "#c3a6ff"];
  const flowers: { x: number; z: number; colour: string }[] = [];
  const pebbles: { x: number; z: number; size: number }[] = [];
  const blocked = (x: number, z: number) =>
    Math.hypot(x, z) > radius - 0.8 ||
    world.objects.some((o) => Math.hypot(o.position.x - x, o.position.z - z) < 2.8) ||
    world.obstacles.some((o) =>
      o.shape === "circle"
        ? Math.hypot(o.x - x, o.z - z) < o.radius + 0.3
        : Math.abs(o.x - x) < o.halfWidth + 0.3 && Math.abs(o.z - z) < o.halfDepth + 0.3,
    );
  for (let i = 0; i < 900 && flowers.length + pebbles.length < 320; i++) {
    const x = randomBetween(rng, -radius, radius);
    const z = randomBetween(rng, -radius, radius);
    if (blocked(x, z)) continue;
    if (i % 6 === 0) pebbles.push({ x, z, size: 0.15 + rng.next() * 0.2 });
    else flowers.push({ x, z, colour: flowerColours[i % flowerColours.length] ?? "#ffffff" });
  }
  const dummy = new THREE.Object3D();
  const flowerMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.09, 6, 4),
    material("#ffffff"),
    Math.max(1, flowers.length),
  );
  flowers.forEach((f, i) => {
    dummy.position.set(f.x, 0.12, f.z);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    flowerMesh.setColorAt(i, new THREE.Color(f.colour));
  });
  const pebbleMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    material("#9ca3af"),
    Math.max(1, pebbles.length),
  );
  pebbles.forEach((p, i) => {
    dummy.position.set(p.x, 0.06, p.z);
    dummy.scale.set(p.size, p.size * 0.6, p.size);
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(i, dummy.matrix);
  });
  // Too small to cast a visible shadow: skipping the shadow pass saves work for nothing lost.
  flowerMesh.receiveShadow = true;
  pebbleMesh.receiveShadow = true;
  group.add(flowerMesh, pebbleMesh);
  return group;
}
