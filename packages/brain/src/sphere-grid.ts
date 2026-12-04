import { distance, normalise, type Point } from "./planet.ts";

/*
 * A grid over a whole planet, for finding the way (paths.ts).
 *
 * A flat grid can't cover a ball, so this is a "cube-sphere": picture a cube inside the
 * planet, each of its 6 faces cut into `size` × `size` squares, and the cube blown up like a
 * balloon until it fills the sphere. Every square becomes a cell on the surface. Cells come
 * out nearly the same size everywhere (the squares are spaced by angle, not evenly along the
 * face, which would make cells near the cube's corners much smaller).
 *
 * It's lean, so a big planet (hundreds of thousands of cells) costs almost nothing to keep:
 * a point's cell is a little arithmetic, a cell's centre is worked out when asked for, and a
 * neighbour on the same face is just next door in the numbering. Only the cells along the
 * cube's edges, whose neighbours are on another face, keep a small table.
 */

export interface SphereGrid {
  /** Cells along each side of each face. */
  readonly size: number;
  readonly radius: number;
  /** 6 × size × size. */
  readonly count: number;
  /** Neighbours of the cells along the cube's edges (8 per cell, -1 where there's none). */
  readonly edgeNeighbours: ReadonlyMap<number, Int32Array>;
  /** Where each row of cells sits across a face (tan of its angle), worked out once. */
  readonly spacing: Float64Array;
}

/** Which axis each face looks along (0 x, 1 y, 2 z), and which way (+1 or -1). */
const FACES: readonly { readonly axis: 0 | 1 | 2; readonly sign: 1 | -1 }[] = [
  { axis: 0, sign: 1 },
  { axis: 0, sign: -1 },
  { axis: 1, sign: 1 },
  { axis: 1, sign: -1 },
  { axis: 2, sign: 1 },
  { axis: 2, sign: -1 },
];

const component = (p: Point, axis: number) => (axis === 0 ? p.x : axis === 1 ? p.y : p.z);

/**
 * Turns face coordinates into a direction: `a` and `b` run from -1 to 1 across the face
 * (spaced by angle). Values a little beyond ±1 give directions just over the face's edge,
 * on the next face, which is how neighbours across an edge are found.
 */
function directionOn(face: number, a: number, b: number): Point {
  const { axis, sign } = FACES[face] ?? { axis: 0, sign: 1 };
  // Equal-angle spacing: a runs evenly in angle, so the point on the cube face is tan(angle).
  const u = Math.tan((a * Math.PI) / 4);
  const v = Math.tan((b * Math.PI) / 4);
  // The face's own axis gets the sign; the other two get u and v, in turn.
  const values = [0, 0, 0];
  values[axis] = sign;
  values[(axis + 1) % 3] = u;
  values[(axis + 2) % 3] = v;
  return normalise({ x: values[0] ?? 0, y: values[1] ?? 0, z: values[2] ?? 0 });
}

/** The face coordinate (-1 to 1) of the middle of cell `index` along a side. */
const coordinate = (size: number, index: number) => ((index + 0.5) / size) * 2 - 1;

/** Which cell a direction (or a point) falls in. */
export function cellAt(grid: Pick<SphereGrid, "size">, p: Point): number {
  const ax = Math.abs(p.x);
  const ay = Math.abs(p.y);
  const az = Math.abs(p.z);
  const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  const major = component(p, axis);
  const face = axis * 2 + (major >= 0 ? 0 : 1);
  const m = Math.abs(major) || 1;
  // Back from the point on the cube face to the evenly spaced angle.
  const a = (Math.atan(component(p, (axis + 1) % 3) / m) * 4) / Math.PI;
  const b = (Math.atan(component(p, (axis + 2) % 3) / m) * 4) / Math.PI;
  const { size } = grid;
  const i = Math.min(size - 1, Math.max(0, Math.floor(((a + 1) / 2) * size)));
  const j = Math.min(size - 1, Math.max(0, Math.floor(((b + 1) / 2) * size)));
  return (face * size + j) * size + i;
}

/**
 * Writes a cell's centre (on the surface) into `out` as x, y, z: no allocation, for searches
 * that look at thousands of cells.
 */
export function centreInto(grid: SphereGrid, cell: number, out: Float64Array): Float64Array {
  const { size } = grid;
  const i = cell % size;
  const j = Math.floor(cell / size) % size;
  const face = Math.floor(cell / (size * size));
  const axis = face >> 1; // two faces per axis
  const sign = face % 2 === 0 ? 1 : -1;
  const u = grid.spacing[i] ?? 0;
  const v = grid.spacing[j] ?? 0;
  const scaleBy = grid.radius / Math.sqrt(1 + u * u + v * v);
  out[axis] = sign * scaleBy;
  out[(axis + 1) % 3] = u * scaleBy;
  out[(axis + 2) % 3] = v * scaleBy;
  return out;
}

const centre = new Float64Array(3);
/** The centre of a cell, on the surface. */
export function centreOf(grid: SphereGrid, cell: number): Point {
  centreInto(grid, cell, centre);
  return { x: centre[0] ?? 0, y: centre[1] ?? 0, z: centre[2] ?? 0 };
}

const OFFSETS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

/** Calls `visit` with each neighbour of a cell (up to 8) and the metres to it. */
export function forEachNeighbour(
  grid: SphereGrid,
  cell: number,
  visit: (next: number, metres: number) => void,
): void {
  const here = centreOf(grid, cell);
  const across = grid.edgeNeighbours.get(cell);
  if (across) {
    for (const next of across) if (next >= 0) visit(next, distance(here, centreOf(grid, next)));
    return;
  }
  // Not on an edge: all eight neighbours are on this face, next door in the numbering.
  const { size } = grid;
  for (const [di, dj] of OFFSETS) {
    const next = cell + di + dj * size;
    visit(next, distance(here, centreOf(grid, next)));
  }
}

/**
 * The neighbours of a cell (up to 8), without the distances: cheaper, for spreading outwards.
 * Fills and returns `out`.
 */
export function neighboursOf(grid: SphereGrid, cell: number, out: number[] = []): number[] {
  out.length = 0;
  const across = grid.edgeNeighbours.get(cell);
  if (across) {
    for (const next of across) if (next >= 0) out.push(next);
    return out;
  }
  for (const [di, dj] of OFFSETS) out.push(cell + di + dj * grid.size);
  return out;
}

/** Builds the grid for a planet: `size` cells along each side of each of the 6 faces. */
export function createSphereGrid(radius: number, size: number): SphereGrid {
  const edgeNeighbours = new Map<number, Int32Array>();
  const spacing = new Float64Array(size);
  for (let i = 0; i < size; i++) spacing[i] = Math.tan((coordinate(size, i) * Math.PI) / 4);
  const grid: SphereGrid = { size, radius, count: 6 * size * size, edgeNeighbours, spacing };
  const onEdge = (index: number) => index === 0 || index === size - 1;
  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        if (!onEdge(i) && !onEdge(j)) continue;
        const cell = (face * size + j) * size + i;
        const found: number[] = [];
        for (const [di, dj] of OFFSETS) {
          const ni = i + di;
          const nj = j + dj;
          // On this face, the neighbour is just next door; off its edge, find which cell of
          // the next face that spot lands in.
          const next =
            ni >= 0 && ni < size && nj >= 0 && nj < size
              ? (face * size + nj) * size + ni
              : cellAt(grid, directionOn(face, coordinate(size, ni), coordinate(size, nj)));
          if (next !== cell && !found.includes(next)) found.push(next); // corners can repeat
        }
        const table = new Int32Array(8).fill(-1);
        table.set(found);
        edgeNeighbours.set(cell, table);
      }
    }
  }
  return grid;
}

/** How big a cell is across, roughly, in metres (the average). */
export function cellSize(grid: Pick<SphereGrid, "size" | "radius">): number {
  return ((Math.PI / 2) * grid.radius) / grid.size;
}
