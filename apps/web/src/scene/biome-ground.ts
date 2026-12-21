import {
  createRng,
  distance,
  overlapsObstacle,
  railwayCovers,
  randomPoint,
  travel,
  type Biome,
  type BiomeMap,
  type Lake,
  type Point,
  type World,
} from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { FLOWER_HEIGHT, flowerPetalsGeometry, flowerStemGeometry } from "./flowers.ts";
import { createNearbyBatch, type BatchItem } from "./nearby-batch.ts";
import { groundMatrix } from "./planet-frame.ts";

/*
 * The planet's ground, coloured by biome in a low-poly patchwork: every triangle is one flat
 * colour, the biome at its middle with a touch of random shade, so edges between biomes are
 * a little jagged and the ground looks hand-cut rather than painted. Plus the lake's water,
 * and flowers and pebbles where they belong (drawn only near the camera).
 */

/** Each biome's ground colour. */
export const GROUND_COLOURS: Readonly<Record<Biome, string>> = {
  town: "#8fd06a",
  forest: "#5fae4e",
  beach: "#f0d898",
  lake: "#3f8fb5",
  desert: "#e6b46a",
  snow: "#eef4fa",
};
/** How much each triangle's shade may vary: a little, so the facets show. */
const SHADE_SPREAD = 0.05;
/** Triangles round the planet: each about 3 m across at the equator. */
const SEGMENTS = 192;

/** Flowers and pebbles this far from the camera aren't drawn: too small to see. */
const SMALL_THINGS_DISTANCE = 40;
/** Where flowers grow, and where pebbles lie. */
const FLOWERY: readonly Biome[] = ["town", "forest"];
const PEBBLY: readonly Biome[] = ["forest", "beach", "desert"];

export interface PlanetGround {
  readonly group: THREE.Group;
  /** Draws only the flowers and pebbles that can be seen from `eye` (on the planet). */
  refresh(eye: Point): void;
}

/** The ball of ground, one flat colour per triangle. */
function groundMesh(radius: number, biomes: BiomeMap): THREE.Mesh {
  // Unshared corners, so each triangle can have a colour of its own.
  const geometry = new THREE.SphereGeometry(radius, SEGMENTS, SEGMENTS * 0.75).toNonIndexed();
  const position = geometry.getAttribute("position");
  const colours = new Float32Array(position.count * 3);
  const rng = createRng(2026);
  const colour = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };
  for (let v = 0; v < position.count; v += 3) {
    // The triangle's middle, pressed out onto the surface.
    const middle = new THREE.Vector3();
    for (let k = 0; k < 3; k++) {
      middle.x += position.getX(v + k);
      middle.y += position.getY(v + k);
      middle.z += position.getZ(v + k);
    }
    middle.setLength(radius);
    colour.set(GROUND_COLOURS[biomes.at({ x: middle.x, y: middle.y, z: middle.z })]);
    colour.getHSL(hsl);
    colour.setHSL(hsl.h, hsl.s, hsl.l * (1 + (rng.next() * 2 - 1) * SHADE_SPREAD));
    for (let k = 0; k < 3; k++) colours.set([colour.r, colour.g, colour.b], (v + k) * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  const ground = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }),
  );
  ground.receiveShadow = true;
  return ground;
}

/**
 * The lake's surface: a curved sheet just above the ground (a flat disc would sink into the
 * planet at its middle), a little wider than the water the pet walks round, so the jagged
 * lake bed doesn't show at the shore.
 */
function lakeWater(lake: Lake): THREE.Mesh {
  const rings = 10;
  const around = 64;
  const lift = 0.12;
  const reach = lake.radius + 0.6;
  const positions: number[] = [];
  const indices: number[] = [];
  const surface = (p: Point) => {
    const scale = 1 + lift / Math.hypot(p.x, p.y, p.z);
    positions.push(p.x * scale, p.y * scale, p.z * scale);
  };
  surface(lake.at);
  for (let r = 1; r <= rings; r++) {
    for (let a = 0; a < around; a++) {
      surface(travel(lake.at, (a / around) * Math.PI * 2, (r / rings) * reach));
    }
  }
  const ring = (r: number, a: number) => (r === 0 ? 0 : 1 + (r - 1) * around + (a % around));
  for (let a = 0; a < around; a++) indices.push(0, ring(1, a + 1), ring(1, a));
  for (let r = 1; r < rings; r++) {
    for (let a = 0; a < around; a++) {
      indices.push(ring(r, a), ring(r, a + 1), ring(r + 1, a));
      indices.push(ring(r, a + 1), ring(r + 1, a + 1), ring(r + 1, a));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const water = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: "#4fb8e8",
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
      // Seen from above either way, whichever way round its triangles came out.
      side: THREE.DoubleSide,
    }),
  );
  water.receiveShadow = true;
  return water;
}

/** The planet's ground, its lakes, and its flowers and pebbles. */
export function createPlanetGround(world: World, biomes: BiomeMap): PlanetGround {
  const group = new THREE.Group();
  group.add(groundMesh(world.radius, biomes));
  for (const lake of biomes.lakes) group.add(lakeWater(lake));

  // Flowers and pebbles in fixed spots (seeded, so the planet looks the same every visit),
  // about as many per square metre as ever, where each belongs, kept away from what the pet
  // uses and out of everything solid.
  const rng = createRng(2026);
  const flowerColours = ["#ffffff", "#ffd166", "#ef476f", "#c3a6ff"];
  const area = 4 * Math.PI * world.radius ** 2;
  const wanted = Math.round(area / 13);
  const flowers: BatchItem[] = [];
  const pebbles: BatchItem[] = [];
  const blocked = (p: Point) =>
    // (Not the roaming animals: they came later, and the flowers stayed where they were.)
    world.objects.some((o) => !o.roams && distance(o.position, p) < 2.8) ||
    overlapsObstacle(world.obstacles, p, 0.3);
  // (Asked last, once a spot's random numbers are drawn, so the rest keep theirs.)
  const onRailway = railwayCovers(world);
  const local = new THREE.Matrix4();
  for (let i = 0; i < wanted * 3 && flowers.length + pebbles.length < wanted; i++) {
    const at = randomPoint(rng, world.radius);
    const biome = biomes.at(at);
    const pebble = i % 6 === 0;
    if (!(pebble ? PEBBLY : FLOWERY).includes(biome) || blocked(at)) continue;
    if (pebble) {
      const size = 0.15 + rng.next() * 0.2;
      local.makeScale(size, size * 0.6, size);
      const matrix = groundMatrix(at, Math.PI, 0.06).multiply(local);
      if (onRailway(at, size)) continue;
      pebbles.push({ at, matrix, colour: null, height: 0.1, reach: size });
    } else {
      const colour = new THREE.Color(flowerColours[i % flowerColours.length] ?? "#ffffff");
      // Each turned its own way and a little taller or shorter, from its number rather than
      // the random numbers, so every flower and pebble keeps its spot.
      const size = 0.85 + ((i * 7919) % 100) / 330;
      if (onRailway(at, 0.15)) continue;
      local.makeScale(size, size, size);
      flowers.push({
        at,
        matrix: groundMatrix(at, i * 2.399, 0).multiply(local),
        colour,
        height: FLOWER_HEIGHT,
        reach: 0.1,
      });
    }
  }
  const material = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  // Too small to cast a visible shadow: skipping the shadow pass saves work for nothing lost.
  const small = { maxDistance: SMALL_THINGS_DISTANCE, castShadow: false };
  // Two batches for the flowers, sharing their spots: stems, leaves and centres (coloured by
  // their vertices), and the petals, each flower tinted its own colour. Seen from both sides:
  // the leaves and petals are flat.
  const greenery = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const petals = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
  const batches = [
    createNearbyBatch(flowerStemGeometry(), greenery, flowers, { ...small, tinted: false }),
    createNearbyBatch(flowerPetalsGeometry(), petals, flowers, small),
    createNearbyBatch(new THREE.DodecahedronGeometry(1, 0), material("#9ca3af"), pebbles, small),
  ];
  for (const batch of batches) group.add(batch.mesh);
  return {
    group,
    refresh(eye) {
      for (const batch of batches) batch.refresh(eye);
    },
  };
}
