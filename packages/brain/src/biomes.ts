import { distance, normalise, pointAt, travel, type Point } from "./planet.ts";

/*
 * Where the planet's biomes are, laid out like a little Earth: snow at both poles, a small
 * town round home with a lake and its beach beside it, forest all around, and a desert on
 * the far side, across the equator. Each edge wobbles a little, so nothing looks drawn with
 * compasses, but the same spot is always the same biome.
 */

export type Biome = "town" | "forest" | "beach" | "lake" | "desert" | "snow";

export const BIOMES: readonly Biome[] = ["town", "forest", "beach", "lake", "desert", "snow"];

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
  /** The lake: a round patch of water, with the beach round it. */
  readonly lake: { readonly at: Point; readonly radius: number };
  /** The middle of the desert, on the far side of the planet. */
  readonly desert: Point;
}

/** Snow above this latitude, north and south. */
const SNOW_LATITUDE = (62 * Math.PI) / 180;
/** The lake is this far east of home, as a share of the planet's radius, and this big. */
const LAKE_FROM_HOME = 0.6;
const LAKE_RADIUS = 0.14;
/** Sand round the lake, metres. */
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

export function createBiomeMap(spec: BiomeSpec): BiomeMap {
  const { radius, home } = spec;
  // East of home, along a great circle.
  const lake = {
    at: travel(home, Math.PI / 2, LAKE_FROM_HOME * radius),
    radius: LAKE_RADIUS * radius,
  };
  // On the equator, half way round the planet from home's longitude.
  const homeLongitude = Math.atan2(-home.z, home.x);
  const desert = pointAt(radius, 0, homeLongitude + Math.PI);

  return {
    lake,
    desert,
    at(p) {
      const w = wobble(p);
      const latitude = Math.asin(Math.max(-1, Math.min(1, p.y / radius)));
      if (Math.abs(latitude) > SNOW_LATITUDE + w * 0.06) return "snow";
      // The water is an exact circle, so it matches the lake the pet walks round.
      const fromLake = distance(p, lake.at);
      if (fromLake < lake.radius) return "lake";
      if (fromLake < lake.radius + BEACH_WIDTH + w * 2) return "beach";
      if (distance(p, home) < spec.townRadius + w * 3) return "town";
      if (distance(p, desert) < DESERT_RADIUS * radius + w * 10) return "desert";
      return "forest";
    },
  };
}
