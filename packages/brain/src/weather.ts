import { createBiomeMap, type Biome, type BiomeMap, type BiomeSpec } from "./biomes.ts";
import { HOUR_MS } from "./clock.ts";
import type { Point } from "./planet.ts";
import type { World } from "./world.ts";

/*
 * The weather, anywhere on the planet at any moment: worked out from the pet's clock and the
 * place, never stored, so the server and every visitor agree without passing it around.
 *
 * Underneath is one smooth "storminess", 0 to 1, drifting over hours (a few fixed random
 * values a few hours apart, blended smoothly). Its timing shifts from place to place, so a
 * front sweeps across the planet: it can be raining in town while the far side is clear.
 * Each biome turns storminess into its own weather: rain over the town, forest, lake and
 * beach; snow (more often) in the snow; the desert only gets a few high clouds.
 */

export type Falling = "none" | "rain" | "snow";

export interface Weather {
  /** How cloudy, 0 (clear blue) to 1 (heavy grey). */
  readonly clouds: number;
  /** What's falling, if anything. */
  readonly falling: Falling;
  /** How hard it's falling, 0 to 1 (0 when nothing is). */
  readonly intensity: number;
}

/** Storminess picks a fresh random value this often, hours; in between it blends. */
const SPELL_HOURS = 4;
/**
 * The first day after the clock starts is always fair, a gentle start for a newborn; the
 * weather then comes in over the next `CALM_EASE_HOURS`.
 */
const CALM_DAY_HOURS = 24;
const CALM_EASE_HOURS = 12;
/** Above this storminess it rains (or snows); below it, the sky's just more or less cloudy. */
const RAIN_FROM = 0.62;
const SNOW_FROM = 0.5;

/** A fixed, well-mixed number from 0 to 1 for a whole number: the same everywhere. */
function knot(n: number): number {
  // An integer hash (from Hugo Elias / common shader code): plain arithmetic, no RNG state.
  let x = (Math.trunc(n) * 374761393 + 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Fronts sweep across the planet along this direction, taking `2 × SWEEP_HOURS` to get from
 * one side to the other.
 *
 * Not by longitude: round the poles every longitude is a few steps apart, so two spots a
 * metre or two apart there would be hours apart in weather (snowing on the pet, clear where
 * you stand). Distance along a fixed axis changes smoothly everywhere.
 */
const SWEEP_HOURS = 6;
const SWEEP_AXIS = (() => {
  const x = 0.8;
  const y = 0.3;
  const z = -0.52;
  const length = Math.hypot(x, y, z);
  return { x: x / length, y: y / length, z: z / length };
})();

/** How stormy it is at `point` at `nowMs`, 0 to 1: smooth over hours, sweeping across. */
export function storminess(point: Point, nowMs: number): number {
  // When a front gets somewhere depends on how far along the sweep it is (-1 to 1).
  const length = Math.hypot(point.x, point.y, point.z) || 1;
  const along = (point.x * SWEEP_AXIS.x + point.y * SWEEP_AXIS.y + point.z * SWEEP_AXIS.z) / length;
  const hours = nowMs / HOUR_MS - along * SWEEP_HOURS;
  const spell = hours / SPELL_HOURS;
  const i = Math.floor(spell);
  const t = spell - i;
  // Smoothstep between this spell's value and the next.
  const blend = t * t * (3 - 2 * t);
  const raw = knot(i) + (knot(i + 1) - knot(i)) * blend;
  const calm = Math.min(1, Math.max(0, (nowMs / HOUR_MS - CALM_DAY_HOURS) / CALM_EASE_HOURS));
  return raw * calm;
}

// WeakMap ≈ a ConditionalWeakTable: one map per layout, dropped when the layout is.
const maps = new WeakMap<BiomeSpec, BiomeMap>();

/** The world's biome map, made once per layout; null if the world has no biomes. */
export function biomeMapOf(world: World): BiomeMap | null {
  if (!world.biomes) return null;
  let map = maps.get(world.biomes);
  if (!map) {
    map = createBiomeMap(world.biomes);
    maps.set(world.biomes, map);
  }
  return map;
}

/** The biome at a spot, if the world knows its biomes; otherwise mild, like a forest. */
export function biomeOf(world: World, point: Point): Biome {
  return biomeMapOf(world)?.at(point) ?? "forest";
}

/** The weather in a biome for a given storminess. */
export function weatherFor(biome: Biome, storm: number): Weather {
  if (biome === "desert") {
    // Dry: at most a few high clouds when a big front comes through.
    return { clouds: Math.max(0, storm - 0.7) * 1.2, falling: "none", intensity: 0 };
  }
  const from = biome === "snow" ? SNOW_FROM : RAIN_FROM;
  const clouds = Math.min(1, Math.max(0, (storm - 0.25) / (from - 0.25)));
  if (storm < from) return { clouds: clouds * 0.85, falling: "none", intensity: 0 };
  return {
    clouds: 1,
    falling: biome === "snow" ? "snow" : "rain",
    intensity: Math.min(1, (storm - from) / (1 - from) + 0.15),
  };
}

/** The weather at a spot on the planet at a moment. */
export function weatherAt(world: World, point: Point, nowMs: number): Weather {
  return weatherFor(biomeOf(world, point), storminess(point, nowMs));
}
