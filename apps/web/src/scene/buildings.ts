import { bearing, directionAt, offset, type Obstacle, type Point, type World } from "@wubbo/brain";

/*
 * The shape of a building you can walk into: its walls (with a doorway in the front one) and
 * where the pet is inside. Plain maths, no Three.js, so the scenery (what's drawn), walk-mode
 * collisions (what's solid) and the pet's placement all agree, and it's easy to test.
 *
 * A building is laid out in its own frame, as on flat ground, with its door towards +z. That
 * frame is then stood on the planet at the building's spot, facing its way (planet-frame.ts
 * does the same for drawing, so the two line up).
 *
 * The brain still treats each building as one solid box: the pet walks to the door and goes
 * in, it doesn't find its way around inside.
 */

type Box = Extract<Obstacle, { shape: "box" }>;

/** How thick the walls are, metres. */
export const WALL = 0.2;
/** How wide each kind of building's doorway is, metres: the shed's front is mostly open. */
const DOORWAYS: Readonly<Record<string, number>> = { house: 1.4, shed: 2.2 };
/** How wide a building's doorway is, metres. */
export function doorwayOf(kind: string): number {
  return DOORWAYS[kind] ?? 1.4;
}
/** Walls are this share of the building's height; the roof is the rest. */
export const WALL_SHARE = 0.62;

export interface BuildingLayout {
  readonly kind: string;
  /** The building's middle on the ground. */
  readonly at: Point;
  /** Which way the door faces: a compass bearing. */
  readonly facing: number;
  /** Size across the front (width) and front to back (depth), metres. */
  readonly width: number;
  readonly depth: number;
  readonly wallHeight: number;
  /** How wide the doorway is, metres. */
  readonly doorway: number;
  /** The walls as boxes on the planet: back, two sides, and the front either side of the door. */
  readonly walls: readonly Box[];
  /** Where the pet is drawn while inside, which way it faces (along the ground), and how high. */
  readonly inside: { readonly position: Point; readonly facing: Point; readonly lift: number };
}

/** What's inside each kind of building, against the back wall. */
const INTERIOR: Readonly<Record<string, { fromBack: number; lift: number }>> = {
  house: { fromBack: 1.3, lift: 0.25 }, // curled up on the bed
  shed: { fromBack: 1.2, lift: 0 }, // standing at the workbench
};

/**
 * A point given in a building's own frame (door towards +z), on the planet. The model's +x is
 * a quarter turn anticlockwise from its front (east, for a door facing south).
 */
export function fromBuildingFrame(
  frame: { readonly at: Point; readonly facing: number },
  x: number,
  z: number,
): Point {
  const sin = Math.sin(frame.facing);
  const cos = Math.cos(frame.facing);
  // Front is (sin, cos) in (east, north); +x is the front turned a quarter anticlockwise.
  return offset(frame.at, z * sin - x * cos, z * cos + x * sin);
}

/** Works out a building's walls, doorway and inside spot. */
export function layOutBuilding(box: Box): BuildingLayout {
  const width = box.halfWidth * 2;
  const depth = box.halfDepth * 2;
  const wallHeight = box.height * WALL_SHARE;

  /** A wall from its middle and half-sizes in the building's own frame. */
  const wall = (x: number, z: number, halfAcross: number, halfAlong: number): Box => ({
    shape: "box",
    kind: `${box.kind}-wall`,
    at: fromBuildingFrame(box, x, z),
    facing: box.facing,
    halfWidth: halfAcross,
    halfDepth: halfAlong,
    height: wallHeight,
  });
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = WALL / 2;
  const doorWidth = doorwayOf(box.kind);
  const frontPiece = (halfW - doorWidth / 2) / 2;
  const walls = [
    wall(0, -halfD + t, halfW, t), // back
    wall(-halfW + t, 0, t, halfD), // one side
    wall(halfW - t, 0, t, halfD), // the other side
    wall(-halfW + frontPiece, halfD - t, frontPiece, t), // front, one side of the door
    wall(halfW - frontPiece, halfD - t, frontPiece, t), // front, the other side
  ];

  const interior = INTERIOR[box.kind] ?? { fromBack: 1, lift: 0 };
  const position = fromBuildingFrame(box, 0, -halfD + interior.fromBack);
  const doorway = fromBuildingFrame(box, 0, halfD);
  return {
    kind: box.kind,
    at: box.at,
    facing: box.facing,
    width,
    depth,
    wallHeight,
    doorway: doorWidth,
    walls,
    // Facing out towards the door.
    inside: {
      position,
      facing: directionAt(position, bearing(position, doorway)),
      lift: interior.lift,
    },
  };
}

const layouts = new WeakMap<World["obstacles"], BuildingLayout[]>();

/**
 * Every building in the world (box obstacles whose kind matches an object, like "house").
 * Worked out once per world: it's asked for every frame while walking.
 */
export function buildingsOf(world: World): BuildingLayout[] {
  const cached = layouts.get(world.obstacles);
  if (cached) return cached;
  const found = world.obstacles
    .filter((o): o is Box => o.shape === "box" && world.objects.some((obj) => obj.id === o.kind))
    .map(layOutBuilding);
  layouts.set(world.obstacles, found);
  return found;
}
