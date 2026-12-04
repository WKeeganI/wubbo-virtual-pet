import {
  createRng,
  distance,
  overlapsObstacle,
  randomPoint,
  type Point,
  type World,
  type WorldObject,
} from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { groundMatrix } from "./planet-frame.ts";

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
  group.name = object.id;
  return group;
}

/** The planet itself: a ball of grass, with flowers and pebbles dotted over it. */
export function createPlanetGround(world: World): THREE.Group {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(world.radius, 96, 64),
    material("#7ec86a"),
  );
  ground.receiveShadow = true;
  group.add(ground);

  // Flowers and pebbles in fixed spots (seeded, so the planet looks the same every visit),
  // two batched meshes in all, kept away from what the pet uses and out of trees and rocks.
  const rng = createRng(2026);
  const flowerColours = ["#ffffff", "#ffd166", "#ef476f", "#c3a6ff"];
  const flowers: { at: Point; colour: string }[] = [];
  const pebbles: { at: Point; size: number }[] = [];
  const blocked = (p: Point) =>
    world.objects.some((o) => distance(o.position, p) < 2.8) ||
    overlapsObstacle(world.obstacles, p, 0.3);
  for (let i = 0; i < 1200 && flowers.length + pebbles.length < 380; i++) {
    const at = randomPoint(rng, world.radius);
    if (blocked(at)) continue;
    if (i % 6 === 0) pebbles.push({ at, size: 0.15 + rng.next() * 0.2 });
    else flowers.push({ at, colour: flowerColours[i % flowerColours.length] ?? "#ffffff" });
  }
  const matrix = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const flowerMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.09, 6, 4),
    material("#ffffff"),
    Math.max(1, flowers.length),
  );
  flowers.forEach((f, i) => {
    flowerMesh.setMatrixAt(i, groundMatrix(f.at, Math.PI, 0.12, matrix));
    flowerMesh.setColorAt(i, new THREE.Color(f.colour));
  });
  const pebbleMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    material("#9ca3af"),
    Math.max(1, pebbles.length),
  );
  pebbles.forEach((p, i) => {
    local.makeScale(p.size, p.size * 0.6, p.size);
    pebbleMesh.setMatrixAt(i, groundMatrix(p.at, Math.PI, 0.06, matrix).multiply(local));
  });
  // Too small to cast a visible shadow: skipping the shadow pass saves work for nothing lost.
  flowerMesh.receiveShadow = true;
  pebbleMesh.receiveShadow = true;
  group.add(flowerMesh, pebbleMesh);
  return group;
}
