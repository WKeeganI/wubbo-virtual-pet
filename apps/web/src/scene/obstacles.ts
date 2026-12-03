import type { Vec2, World } from "@wubbo/brain";
import type { Obstacle } from "../player/movement.ts";

/**
 * Things you bump into that aren't in the brain's obstacle list because the pet walks right
 * up to them: the bowl, the ball and the bird tree's trunk. Sizes match how they're drawn
 * (objects.ts), with a height you'd have to jump over.
 */
const OBJECT_SHAPES: Readonly<Record<string, { radius: number; height: number }>> = {
  bowl: { radius: 0.55, height: 0.35 },
  ball: { radius: 0.3, height: 0.6 },
  tree: { radius: 0.45, height: Infinity },
};
/** The pet: about as wide and tall as its blob. */
const PET = { radius: 0.6, height: 1.2 };

/**
 * Everything solid for someone walking in first person: the world's trees, bushes, rocks and
 * buildings (the same list the pet finds its way around), the objects above, and the pet.
 */
export function obstaclesFor(world: World, pet: Vec2 | null): Obstacle[] {
  const obstacles: Obstacle[] = [...world.obstacles];
  for (const object of world.objects) {
    const shape = OBJECT_SHAPES[object.id];
    if (shape) obstacles.push({ shape: "circle", ...object.position, ...shape });
  }
  if (pet) obstacles.push({ shape: "circle", ...pet, ...PET });
  return obstacles;
}
