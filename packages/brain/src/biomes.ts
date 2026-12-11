import { distance, normalise, pointAt, travel, type Point } from "./planet.ts";

/*
 * Where the planet's biomes are, laid out like a little Earth: snow at both poles, a small
 * town round home with a lake and its beach beside it, forest all around, and a desert on
 * the far side, across the equator. Each edge wobbles a little, so nothing looks drawn with
 * compasses, but the same spot is always the same biome.
 */

export type Biome = "town" | "forest" | "beach" | "lake" | "desert" | "snow";

export const BIOMES: readonly Biome[] = ["town", "forest", "beach", "lake", "desert", "snow"];

/** Where in each biome, for what the pet says: "on the beach", "in the desert". */
export const IN_BIOME: Readonly<Record<Biome, string>> = {
  town: "in the town",
  forest: "in the forest",
  beach: "on the beach",
  lake: "on the lake",
  desert: "in the desert",
  snow: "in the snow",
};

/** How each biome is named in what the pet says: "saw the desert for the first time". */
export const BIOME_NAMES: Readonly<Record<Biome, string>> = {
  town: "the town",
  forest: "the forest",
  beach: "the beach",
  lake: "the lake",
  desert: "the desert",
  snow: "the snow",
};

export interface BiomeSpec {
  readonly radius: number;
  /** Where the pet lives: the middle of town. */
  readonly home: Point;
  /** How far the town reaches from home, metres. */
  readonly townRadius: number;
}

export interface BiomeMap {
  /** Which biome a spot on the planet is in. */
  at(p: Point): Biome;
  /** The lake near town: a round patch of water, with the beach round it. */
  readonly lake: Lake;
  /** Every lake, the one near town first, each with a beach round it. */
  readonly lakes: readonly Lake[];
  /** The middle of the desert, on the far side of the planet. */
  readonly desert: Point;
}

export interface Lake {
  readonly at: Point;
  readonly radius: number;
}

/** Snow above this latitude, north and south. */
const SNOW_LATITUDE = (62 * Math.PI) / 180;
/** The lake is this far east of home, as a share of the planet's radius, and this big. */
const LAKE_FROM_HOME = 0.6;
const LAKE_RADIUS = 0.14;
/**
 * The big lake: south-west of home, out in the forest between the town and the southern snow,
 * this far away (as a share of the planet's radius) and this big.
 */
const BIG_LAKE_BEARING = 1.25 * Math.PI;
const BIG_LAKE_FROM_HOME = 0.95;
const BIG_LAKE_RADIUS = 0.21;
/** Sand round each lake, metres. */
const BEACH_WIDTH = 7;
/** How far the desert reaches from its middle, as a share of the planet's radius. */
const DESERT_RADIUS = 0.95;

/**
 * A smooth, fixed wobble between about -1 and 1 for each spot: a couple of slow waves and a
 * quicker one, so edges bend gently over tens of metres. Plain sines, so it's the same on
 * every machine and needs no random numbers.
 */
export function wobble(p: Point): number {
  const u = normalise(p);
  const slow = Math.sin(4.3 * u.x + 1.1) * Math.sin(3.7 * u.y + 2.3) + Math.sin(5.1 * u.z + 0.7);
  const quick = Math.sin(11.3 * u.x + 7.9 * u.z + 0.4) * Math.sin(9.7 * u.y - 6.1 * u.x + 1.9);
  return Math.max(-1, Math.min(1, slow * 0.4 + quick * 0.35));
}

/** The biomes worth setting off to see: all but the lake, which is only for looking at. */
export const EXPLORABLE_BIOMES: readonly Biome[] = ["town", "forest", "beach", "desert", "snow"];

/**
 * Roughly how far `p` is from `biome`, metres: what an explorer heads towards. The forest is
 * all around everything else, so it's never far (0).
 */
export function distanceToBiome(map: BiomeMap, spec: BiomeSpec, biome: Biome, p: Point): number {
  switch (biome) {
    case "town":
      return Math.max(0, distance(p, spec.home) - spec.townRadius);
    case "beach":
    case "lake":
      return Math.min(...map.lakes.map((lake) => Math.max(0, distance(p, lake.at) - lake.radius)));
    case "desert":
      return Math.max(0, distance(p, map.desert) - DESERT_RADIUS * spec.radius);
    case "snow": {
      // The nearer pole; the snow starts a little way down from it.
      const pole = { x: 0, y: Math.sign(p.y) * spec.radius || spec.radius, z: 0 };
      return Math.max(0, distance(p, pole) - (Math.PI / 2 - SNOW_LATITUDE) * spec.radius);
    }
    case "forest":
      return 0;
  }
}

export function createBiomeMap(spec: BiomeSpec): BiomeMap {
  const { radius, home } = spec;
  // East of home, along a great circle.
  const lake: Lake = {
    at: travel(home, Math.PI / 2, LAKE_FROM_HOME * radius),
    radius: LAKE_RADIUS * radius,
  };
  const bigLake: Lake = {
    at: travel(home, BIG_LAKE_BEARING, BIG_LAKE_FROM_HOME * radius),
    radius: BIG_LAKE_RADIUS * radius,
  };
  const lakes = [lake, bigLake];
  // On the equator, half way round the planet from home's longitude.
  const homeLongitude = Math.atan2(-home.z, home.x);
  const desert = pointAt(radius, 0, homeLongitude + Math.PI);

  return {
    lake,
    lakes,
    desert,
    at(p) {
      const w = wobble(p);
      const latitude = Math.asin(Math.max(-1, Math.min(1, p.y / radius)));
      if (Math.abs(latitude) > SNOW_LATITUDE + w * 0.06) return "snow";
      // The water is an exact circle, so it matches the lake the pet walks round.
      for (const { at, radius: size } of lakes) {
        const fromLake = distance(p, at);
        if (fromLake < size) return "lake";
        if (fromLake < size + BEACH_WIDTH + w * 2) return "beach";
      }
      if (distance(p, home) < spec.townRadius + w * 3) return "town";
      if (distance(p, desert) < DESERT_RADIUS * radius + w * 10) return "desert";
      return "forest";
    },
  };
}
