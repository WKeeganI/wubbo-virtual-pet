import {
  createRng,
  overlapsObstacle,
  railwayCovers,
  randomBetween,
  travel,
  type Point,
  type World,
} from "@wubbo/brain";

/*
 * Where each tuft of long grass grows: scattered through the world's meadows, thinning and
 * shortening towards each patch's edge so it fades into the lawn, and never inside a tree,
 * bush or rock, nor on the railway. Plain maths (no Three.js) so it's easy to test; tall-grass.ts draws it.
 */

export interface Tuft {
  /** Which of the world's meadows it grows in (its index). */
  readonly meadow: number;
  /** Where it grows on the planet. */
  readonly at: Point;
  /** Turn about the vertical, radians. */
  readonly turn: number;
  /** Metres. */
  readonly height: number;
  /** -1 to 1: darker to lighter, so the patch isn't one flat green. */
  readonly shade: number;
}

/** Tufts per square metre in the thick of a patch. */
export const TUFT_DENSITY = 5;
/** The tallest grass, metres: taller than the pet crouching (about 0.65 m). */
export const GRASS_HEIGHT = 1.25;
const SEED = 7;
/** How far a tuft's blades reach out from its roots, metres. */
const BLADE_REACH = 0.5;

/** Every tuft of long grass in the world, the same every time. */
export function grassTufts(
  world: Pick<World, "meadows" | "obstacles"> & Partial<Pick<World, "railway" | "objects">>,
  onStreet: (p: Point, margin: number) => boolean = () => false,
): Tuft[] {
  const onRailway = railwayCovers(world);
  const rng = createRng(SEED);
  const tufts: Tuft[] = [];
  for (const [index, meadow] of world.meadows.entries()) {
    const count = Math.round(Math.PI * meadow.radius ** 2 * TUFT_DENSITY);
    for (let i = 0; i < count; i++) {
      // Even spread over the disc (sqrt), then thin out towards the rim.
      const angle = rng.next() * Math.PI * 2;
      const reach = Math.sqrt(rng.next()) * meadow.radius;
      const edge = reach / meadow.radius; // 0 in the middle, 1 at the rim
      const keep = edge < 0.7 ? 1 : 1 - (edge - 0.7) / 0.3;
      const turn = rng.next() * Math.PI * 2;
      const tall = randomBetween(rng, 0.8, 1);
      const shade = randomBetween(rng, -1, 1);
      if (rng.next() > keep) continue;
      const at = travel(meadow.at, angle, reach);
      if (overlapsObstacle(world.obstacles, at, 0.1)) continue;
      // Kept cut along the railway: blades lean out a good way from their roots.
      if (onRailway(at, BLADE_REACH) || onStreet(at, BLADE_REACH)) continue;
      // Full height in the thick of it, down to about half at the rim.
      const height = GRASS_HEIGHT * tall * (edge < 0.6 ? 1 : 1 - ((edge - 0.6) / 0.4) * 0.5);
      tufts.push({ meadow: index, at, turn, height, shade });
    }
  }
  return tufts;
}
