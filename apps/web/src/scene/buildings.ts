import type { Obstacle, Vec2, World } from "@wubbo/brain";

/*
 * The shape of a building you can walk into: which way its door faces, its walls (with a
 * doorway in the front one), and where the pet is inside. Plain maths, no Three.js, so the
 * scenery (what's drawn), walk-mode collisions (what's solid) and the pet's placement all
 * agree, and it's easy to test.
 *
 * The brain still treats each building as one solid box: the pet walks to the door and goes
 * in, it doesn't find its way around inside.
 */

type Box = Extract<Obstacle, { shape: "box" }>;
type Side = "north" | "south" | "east" | "west";

/** How thick the walls are, metres. */
export const WALL = 0.2;
/** How wide the doorway is, metres. */
export const DOORWAY = 1.4;
/** Walls are this share of the building's height; the roof is the rest. */
export const WALL_SHARE = 0.62;

export interface BuildingLayout {
  readonly kind: string;
  /** The building's centre on the ground. */
  readonly centre: Vec2;
  /** Which way the door faces. */
  readonly side: Side;
  /** Turn to apply to a building drawn facing south (+z), in radians. */
  readonly turn: number;
  /** Size across the front (width) and front to back (depth), metres. */
  readonly width: number;
  readonly depth: number;
  readonly wallHeight: number;
  /** The walls as boxes in world coordinates: back, two sides, and the front either side of the door. */
  readonly walls: readonly Extract<Obstacle, { shape: "box" }>[];
  /** Where the pet is drawn while inside, which way it faces, and how high (on a bed). */
  readonly inside: { readonly position: Vec2; readonly facing: Vec2; readonly lift: number };
}

/** What's inside each kind of building, against the back wall. */
const INTERIOR: Readonly<Record<string, { fromBack: number; lift: number }>> = {
  house: { fromBack: 1.3, lift: 0.25 }, // curled up on the bed
  shed: { fromBack: 1.2, lift: 0 }, // standing at the workbench
};

const TURNS: Readonly<Record<Side, number>> = {
  south: 0,
  north: Math.PI,
  east: Math.PI / 2,
  west: -Math.PI / 2,
};

/** Turns a point given in the building's own frame (door towards +z) into world coordinates. */
function toWorld(layout: { centre: Vec2; turn: number }, local: Vec2): Vec2 {
  const sin = Math.sin(layout.turn);
  const cos = Math.cos(layout.turn);
  return {
    x: layout.centre.x + local.x * cos + local.z * sin,
    z: layout.centre.z - local.x * sin + local.z * cos,
  };
}

/** Which way a building's door faces: towards its object (just outside the door). */
function doorSide(box: Box, world: World): Side {
  const door = world.objects.find((o) => o.id === box.kind)?.position ?? {
    x: box.x,
    z: box.z + 1,
  };
  const dx = door.x - box.x;
  const dz = door.z - box.z;
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? "east" : "west";
  return dz > 0 ? "south" : "north";
}

/** Works out a building's walls, doorway and inside spot. */
export function layOutBuilding(box: Box, world: World): BuildingLayout {
  const side = doorSide(box, world);
  const sideways = side === "east" || side === "west";
  const width = (sideways ? box.halfDepth : box.halfWidth) * 2;
  const depth = (sideways ? box.halfWidth : box.halfDepth) * 2;
  const frame = { centre: { x: box.x, z: box.z }, turn: TURNS[side] };
  const wallHeight = box.height * WALL_SHARE;

  /** A wall from its centre and size in the building's own frame, as a world-space box. */
  const wall = (x: number, z: number, halfAlong: number, halfAcross: number): Box => {
    const at = toWorld(frame, { x, z });
    // A quarter turn swaps which local size lies along world x.
    return {
      shape: "box",
      kind: `${box.kind}-wall`,
      x: at.x,
      z: at.z,
      halfWidth: sideways ? halfAcross : halfAlong,
      halfDepth: sideways ? halfAlong : halfAcross,
      height: wallHeight,
    };
  };
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = WALL / 2;
  const frontPiece = (halfW - DOORWAY / 2) / 2;
  const walls = [
    wall(0, -halfD + t, halfW, t), // back
    wall(-halfW + t, 0, t, halfD), // left
    wall(halfW - t, 0, t, halfD), // right
    wall(-halfW + frontPiece, halfD - t, frontPiece, t), // front, left of the door
    wall(halfW - frontPiece, halfD - t, frontPiece, t), // front, right of the door
  ];

  const interior = INTERIOR[box.kind] ?? { fromBack: 1, lift: 0 };
  const position = toWorld(frame, { x: 0, z: -halfD + interior.fromBack });
  const doorway = toWorld(frame, { x: 0, z: halfD });
  const length = Math.hypot(doorway.x - position.x, doorway.z - position.z) || 1;
  return {
    kind: box.kind,
    centre: frame.centre,
    side,
    turn: frame.turn,
    width,
    depth,
    wallHeight,
    walls,
    inside: {
      position,
      // Facing out towards the door.
      facing: { x: (doorway.x - position.x) / length, z: (doorway.z - position.z) / length },
      lift: interior.lift,
    },
  };
}

/** Every building in the world (box obstacles whose kind matches an object, like "house"). */
export function buildingsOf(world: World): BuildingLayout[] {
  return world.obstacles
    .filter((o): o is Box => o.shape === "box" && world.objects.some((obj) => obj.id === o.kind))
    .map((box) => layOutBuilding(box, world));
}
