import { between, distance, type Point } from "./planet.ts";
import type { Street, World } from "./world.ts";

export const HALF_PATH = 1.05;
const SQUARE = 3.5;

const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** Sample the same centre line for placing lamps, drawing stones and choosing a route. */
export function streetSamples({ from, to }: Street): Point[] {
  const steps = Math.ceil(distance(from, to) / 0.25);
  return Array.from({ length: steps }, (_, i) => between(from, to, (i + 1) / steps));
}

export function streetCovers({ biomes, streets }: Pick<World, "biomes" | "streets">) {
  if (!biomes || !streets?.length) return () => false;
  const centre = streets.flatMap(streetSamples);
  const { home, townRadius } = biomes;
  return (at: Point, margin = 0) =>
    squared(home, at) < (SQUARE + margin) ** 2 ||
    (squared(home, at) < (townRadius + 3 + margin) ** 2 &&
      centre.some((p) => squared(at, p) < (HALF_PATH + margin) ** 2));
}
