import {
  BIOMES,
  isWalkable,
  randomPoint,
  travel,
  type Biome,
  type BiomeMap,
  type Point,
  type Rng,
  type World,
} from "@wubbo/brain";

/** The biomes a local pet can be started in (`?local&biome=desert`): all but the lake. */
export const START_BIOMES: readonly Biome[] = BIOMES.filter((b) => b !== "lake");

/** Whether a URL's `biome` is one a pet can start in. */
export function isStartBiome(value: string | null): value is Biome {
  return value !== null && (START_BIOMES as readonly string[]).includes(value);
}

/** How far round a start spot must be the same biome, metres: so you land well inside it. */
const INSIDE = 8;

/**
 * A spot the pet can stand on in `biome`, picked with `rng` so the same seed gives the same
 * spot, or null if none turns up. It's well inside the biome (the same biome `INSIDE` metres
 * out every way) where there's room for that; a narrow one like the beach just has to be
 * under your feet. For visiting a biome without walking half way round the planet to it.
 */
export function startIn(world: World, biomes: BiomeMap, biome: Biome, rng: Rng): Point | null {
  const deep = (p: Point) =>
    [0, 1, 2, 3].every((k) => biomes.at(travel(p, (k * Math.PI) / 2, INSIDE)) === biome);
  const search = (ok: (p: Point) => boolean) => {
    for (let i = 0; i < 20_000; i++) {
      const p = randomPoint(rng, world.radius);
      if (biomes.at(p) === biome && ok(p) && isWalkable(world, p)) return p;
    }
    return null;
  };
  return search(deep) ?? search(() => true);
}

/**
 * A spot a few metres from a thing in the world (by its id: "castle"), where the pet can
 * stand, or null if there's no such thing.
 */
export function nearThing(world: World, id: string | null): Point | null {
  const thing = id ? world.objects.find((o) => o.id === id) : undefined;
  if (!thing) return null;
  for (let turn = 0; turn < 12; turn++) {
    const spot = travel(thing.position, (turn / 12) * Math.PI * 2, 5);
    if (isWalkable(world, spot)) return spot;
  }
  return thing.position;
}
