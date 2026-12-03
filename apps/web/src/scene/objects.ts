import { createRng, randomBetween, type World, type WorldObject } from "@wubbo/brain";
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

function bed(): THREE.Group {
  const group = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.3, 12, 32), material("#9b7fd1"));
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.3;
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.25, 32), material("#d9ccf5"));
  cushion.position.y = 0.13;
  group.add(rim, cushion);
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
  const stone = material("#a8a29e");
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + (i % 3) * 0.06), stone);
    rock.position.set(Math.cos(angle) * 2.35, 0.1, Math.sin(angle) * 2.35);
    rock.scale.y = 0.6;
    group.add(withShadows(rock));
  }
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

const BUILDERS: Readonly<Record<string, () => THREE.Group>> = { bowl, bed, ball, pond, tree };

/** Builds the mesh for a world object, or a grey box for objects without art yet. */
export function createObjectMesh(object: WorldObject): THREE.Group {
  const build = BUILDERS[object.id] ?? unknownObject;
  const group = withShadows(build());
  group.position.set(object.position.x, 0, object.position.z);
  group.name = object.id;
  return group;
}

/** How far the island reaches from the centre: far enough that the corners of the square
 * the pet can wander in stay on the grass. */
export function islandRadius(world: World): number {
  return world.halfSize * Math.SQRT2 + 1.5;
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

  // Decoration in fixed spots (seeded, so the garden looks the same every visit).
  const rng = createRng(2026);
  const flowerColours = ["#ffffff", "#ffd166", "#ef476f", "#c3a6ff"];
  for (let i = 0; i < 70; i++) {
    const x = randomBetween(rng, -radius, radius);
    const z = randomBetween(rng, -radius, radius);
    const tooClose = world.objects.some(
      (o) => Math.hypot(o.position.x - x, o.position.z - z) < 2.8,
    );
    if (Math.hypot(x, z) > radius - 0.8 || tooClose) continue;
    const isRock = i % 5 === 0;
    const mesh = isRock
      ? new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + rng.next() * 0.3), material("#9ca3af"))
      : new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 8, 6),
          material(flowerColours[i % flowerColours.length] ?? "#ffffff"),
        );
    mesh.position.set(x, isRock ? 0.08 : 0.12, z);
    if (isRock) mesh.scale.y = 0.6;
    group.add(withShadows(mesh));
  }
  return group;
}
