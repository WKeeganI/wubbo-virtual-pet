import { obstaclesNear, type Obstacle, type Point, type World } from "@wubbo/brain";
import { buildingsOf } from "./buildings.ts";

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
/** How far around you obstacles matter when walking, metres. */
const NEARBY = 15;
/** The pet: about as wide and tall as its blob. */
const PET = { radius: 0.6, height: 1.2 };

/** The bed in the house: low enough to hop onto... well, over. */
const BED = { radius: 1, height: 0.45 };

/**
 * Everything solid for someone walking in first person: the world's trees, bushes and rocks
 * (the same list the pet finds its way around), the objects above, and the pet. Buildings
 * are their walls rather than solid boxes, so you can walk in through the door.
 */
export function obstaclesFor(world: World, pet: Point | null, around?: Point): Obstacle[] {
  const buildings = buildingsOf(world);
  // With `around`, only the world's obstacles near there (for walking: there are thousands).
  const candidates = around ? obstaclesNear(world.obstacles, around, NEARBY) : world.obstacles;
  const obstacles: Obstacle[] = candidates.filter(
    (o) => !buildings.some((b) => o.shape === "box" && o.kind === b.kind),
  );
  for (const building of buildings) {
    obstacles.push(...building.walls);
    if (building.kind === "house") {
      obstacles.push({ shape: "circle", kind: "bed", at: building.inside.position, ...BED });
    }
  }
  for (const object of world.objects) {
    const shape = OBJECT_SHAPES[object.id];
    if (shape) obstacles.push({ shape: "circle", kind: object.id, at: object.position, ...shape });
  }
  if (pet) obstacles.push({ shape: "circle", kind: "pet", at: pet, ...PET });
  return obstacles;
}
