import type { Vec2, World } from "@wubbo/brain";
import type { Obstacle } from "../player/movement.ts";

/**
 * How big each object is to bump into, matching how it's drawn (objects.ts): a circle on the
 * ground and a height you'd have to jump over. The pond isn't here: you can wade in.
 */
const SHAPES: Readonly<Record<string, { radius: number; height: number }>> = {
  bowl: { radius: 0.55, height: 0.35 },
  bed: { radius: 1.3, height: 0.5 },
  tree: { radius: 0.45, height: Infinity },
  ball: { radius: 0.3, height: 0.6 },
  pond: { radius: 0, height: 0 },
};
const UNKNOWN = { radius: 0.5, height: 0.8 };
/** The pet: about as wide and tall as its blob. */
const PET = { radius: 0.6, height: 1.2 };

/** Everything in the garden you can't walk through, including the pet itself. */
export function obstaclesFor(world: World, pet: Vec2): Obstacle[] {
  const obstacles: Obstacle[] = world.objects
    .map((object) => ({ ...object.position, ...(SHAPES[object.id] ?? UNKNOWN) }))
    .filter((obstacle) => obstacle.radius > 0);
  obstacles.push({ ...pet, ...PET });
  return obstacles;
}
