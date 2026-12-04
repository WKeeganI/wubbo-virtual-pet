import { distance, normalise, scale, type Point } from "./planet.ts";

/*
 * A grid over a whole planet, for finding the way (paths.ts).
 *
 * A flat grid can't cover a ball, so this is a "cube-sphere": picture a cube inside the
 * planet, each of its 6 faces cut into `size` × `size` squares, and the cube blown up like a
 * balloon until it fills the sphere. Every square becomes a cell on the surface. Cells come
 * out nearly the same size everywhere (the squares are spaced by angle, not evenly along the
 * face, which would make cells near the cube's corners much smaller).
 *
 * Finding a point's cell is a little arithmetic, no searching. Each cell's neighbours (up to
 * 8, fewer at the cube's corners) and the distance to each are worked out once.
 */

export interface SphereGrid {
  /** Cells along each side of each face. */
  readonly size: number;
  readonly radius: number;
  /** 6 × size × size. */
  readonly count: number;
  /** Each cell's centre, on the surface: x, y, z per cell. */
  readonly centres: Float64Array;
  /** Up to 8 neighbours per cell (-1 where there's none). */
  readonly neighbours: Int32Array;
  /** Metres to each of those neighbours. */
  readonly steps: Float64Array;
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

/** The centre of a cell, on the surface. */
export function centreOf(grid: SphereGrid, cell: number): Point {
  return {
    x: grid.centres[cell * 3] ?? 0,
    y: grid.centres[cell * 3 + 1] ?? 0,
    z: grid.centres[cell * 3 + 2] ?? 0,
  };
}

/** Calls `visit` with each neighbour of a cell and the metres to it. */
export function forEachNeighbour(
  grid: SphereGrid,
  cell: number,
  visit: (next: number, metres: number) => void,
): void {
  for (let k = 0; k < 8; k++) {
    const next = grid.neighbours[cell * 8 + k] ?? -1;
    if (next >= 0) visit(next, grid.steps[cell * 8 + k] ?? 0);
  }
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

/** Builds the grid for a planet: `size` cells along each side of each of the 6 faces. */
export function createSphereGrid(radius: number, size: number): SphereGrid {
  const count = 6 * size * size;
  const centres = new Float64Array(count * 3);
  const neighbours = new Int32Array(count * 8).fill(-1);
  const steps = new Float64Array(count * 8);
  const coordinate = (index: number) => ((index + 0.5) / size) * 2 - 1;

  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const centre = scale(directionOn(face, coordinate(i), coordinate(j)), radius);
        centres.set([centre.x, centre.y, centre.z], ((face * size + j) * size + i) * 3);
      }
    }
  }
  const grid: SphereGrid = { size, radius, count, centres, neighbours, steps };

  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const cell = (face * size + j) * size + i;
        const here = centreOf(grid, cell);
        const found: number[] = [];
        for (const [di, dj] of OFFSETS) {
          const ni = i + di;
          const nj = j + dj;
          // On this face, the neighbour is just next door; off its edge, find which cell of
          // the next face that spot lands in.
          const next =
            ni >= 0 && ni < size && nj >= 0 && nj < size
              ? (face * size + nj) * size + ni
              : cellAt(grid, directionOn(face, coordinate(ni), coordinate(nj)));
          if (next === cell || found.includes(next)) continue; // at a cube corner, two can coincide
          found.push(next);
          const k = cell * 8 + found.length - 1;
          neighbours[k] = next;
          steps[k] = distance(here, centreOf(grid, next));
        }
      }
    }
  }
  return grid;
}

/** How big a cell is across, roughly, in metres (the average). */
export function cellSize(grid: SphereGrid): number {
  return ((Math.PI / 2) * grid.radius) / grid.size;
}
