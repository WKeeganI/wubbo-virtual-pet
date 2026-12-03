import { distance, type Vec2 } from "./vec.ts";
import type { Obstacle, World } from "./world.ts";

/*
 * Finding the way around trees, rocks and buildings.
 *
 * The pet's square is cut into a grid of small cells; a cell is blocked if the pet (a circle
 * of `CLEARANCE` metres) would overlap an obstacle there. For each place the pet might head
 * to, a "distance map" records how far every cell is from it, walking around obstacles
 * (Dijkstra's algorithm). Finding a route is then just walking downhill on that map, and the
 * zig-zag of cells is straightened into a few direct legs.
 *
 * The maps are worked out once per destination and remembered (in WeakMaps keyed by the
 * world's obstacle list, so nothing outlives the world it was made for). That keeps the
 * brain fast enough to simulate weeks: most decisions are a lookup.
 */

/** Grid cell size, metres. */
export const CELL = 0.5;
/** How wide the pet is for getting round things: its blob's radius. */
export const CLEARANCE = 0.6;

interface Grid {
  /** Cells along each side. */
  readonly size: number;
  readonly halfSize: number;
  /** 1 where the pet can't stand. */
  readonly blocked: Uint8Array;
}

export interface Route {
  /** Where to walk, in order, ending at the destination. Doesn't include the start. */
  readonly waypoints: readonly Vec2[];
  /** Metres along the route. */
  readonly length: number;
}

const grids = new WeakMap<readonly Obstacle[], Grid>();
const fields = new WeakMap<readonly Obstacle[], Map<string, Float64Array>>();
/** Destinations remembered per world before starting afresh (the ball keeps moving). */
const MAX_FIELDS = 32;

/** Whether a point overlaps an obstacle, with `margin` metres to spare. */
export function overlapsObstacle(obstacles: readonly Obstacle[], p: Vec2, margin: number): boolean {
  for (const o of obstacles) {
    if (o.shape === "circle") {
      if (Math.hypot(p.x - o.x, p.z - o.z) < o.radius + margin) return true;
    } else {
      // Distance from the point to the box (0 inside it).
      const dx = Math.max(Math.abs(p.x - o.x) - o.halfWidth, 0);
      const dz = Math.max(Math.abs(p.z - o.z) - o.halfDepth, 0);
      if (Math.hypot(dx, dz) < margin) return true;
    }
  }
  return false;
}

function gridFor(world: World): Grid {
  const cached = grids.get(world.obstacles);
  if (cached?.halfSize === world.halfSize) return cached;
  const size = Math.ceil((world.halfSize * 2) / CELL);
  const blocked = new Uint8Array(size * size);
  // Only obstacles that could reach into the square matter.
  const nearby = world.obstacles.filter((o) => {
    const reach =
      (o.shape === "circle" ? o.radius : Math.max(o.halfWidth, o.halfDepth)) + CLEARANCE;
    return Math.abs(o.x) - reach < world.halfSize && Math.abs(o.z) - reach < world.halfSize;
  });
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const centre = {
        x: -world.halfSize + (col + 0.5) * CELL,
        z: -world.halfSize + (row + 0.5) * CELL,
      };
      if (overlapsObstacle(nearby, centre, CLEARANCE)) blocked[row * size + col] = 1;
    }
  }
  const grid = { size, halfSize: world.halfSize, blocked };
  grids.set(world.obstacles, grid);
  return grid;
}

function cellOf(grid: Grid, p: Vec2): number {
  const clampCell = (v: number) =>
    Math.min(grid.size - 1, Math.max(0, Math.floor((v + grid.halfSize) / CELL)));
  return clampCell(p.z) * grid.size + clampCell(p.x);
}

function centreOf(grid: Grid, cell: number): Vec2 {
  const row = Math.floor(cell / grid.size);
  const col = cell % grid.size;
  return { x: -grid.halfSize + (col + 0.5) * CELL, z: -grid.halfSize + (row + 0.5) * CELL };
}

/** The nearest cell the pet can stand in (spiralling out), or -1 if there are none. */
function nearestFree(grid: Grid, cell: number): number {
  if (!grid.blocked[cell]) return cell;
  const row0 = Math.floor(cell / grid.size);
  const col0 = cell % grid.size;
  for (let ring = 1; ring < grid.size; ring++) {
    let best = -1;
    let bestDistance = Infinity;
    for (let dr = -ring; dr <= ring; dr++) {
      for (let dc = -ring; dc <= ring; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
        const row = row0 + dr;
        const col = col0 + dc;
        if (row < 0 || col < 0 || row >= grid.size || col >= grid.size) continue;
        const candidate = row * grid.size + col;
        const d = dr * dr + dc * dc;
        if (!grid.blocked[candidate] && d < bestDistance) {
          best = candidate;
          bestDistance = d;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** The eight neighbours: column step, row step, cost. Diagonals cost √2. */
const STEPS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** Calls `visit` for each neighbour the pet can step to (no cutting corners round obstacles). */
function forEachNeighbour(grid: Grid, cell: number, visit: (next: number, cost: number) => void) {
  const row = Math.floor(cell / grid.size);
  const col = cell % grid.size;
  for (const [dc, dr, cost] of STEPS) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || c < 0 || r >= grid.size || c >= grid.size) continue;
    const next = r * grid.size + c;
    if (grid.blocked[next]) continue;
    if (dc !== 0 && dr !== 0) {
      if (grid.blocked[row * grid.size + c] || grid.blocked[r * grid.size + col]) continue;
    }
    visit(next, cost * CELL);
  }
}

/** A simple binary heap of (cell, cost), cheapest first, for Dijkstra. */
function createHeap() {
  const cells: number[] = [];
  const costs: number[] = [];
  const swap = (a: number, b: number) => {
    [cells[a], cells[b]] = [cells[b] ?? 0, cells[a] ?? 0];
    [costs[a], costs[b]] = [costs[b] ?? 0, costs[a] ?? 0];
  };
  return {
    get size() {
      return cells.length;
    },
    push(cell: number, cost: number) {
      cells.push(cell);
      costs.push(cost);
      let i = cells.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if ((costs[parent] ?? 0) <= (costs[i] ?? 0)) break;
        swap(i, parent);
        i = parent;
      }
    },
    pop(): { cell: number; cost: number } {
      const top = { cell: cells[0] ?? 0, cost: costs[0] ?? 0 };
      const lastCell = cells.pop() ?? 0;
      const lastCost = costs.pop() ?? 0;
      if (cells.length > 0) {
        cells[0] = lastCell;
        costs[0] = lastCost;
        let i = 0;
        for (;;) {
          const left = i * 2 + 1;
          const right = left + 1;
          let smallest = i;
          if (left < cells.length && (costs[left] ?? 0) < (costs[smallest] ?? 0)) smallest = left;
          if (right < cells.length && (costs[right] ?? 0) < (costs[smallest] ?? 0))
            smallest = right;
          if (smallest === i) break;
          swap(i, smallest);
          i = smallest;
        }
      }
      return top;
    },
  };
}

/** How far every cell is from `goal`, walking around obstacles (Infinity if cut off). */
function distanceField(world: World, goal: Vec2): Float64Array {
  let perWorld = fields.get(world.obstacles);
  if (!perWorld) {
    perWorld = new Map();
    fields.set(world.obstacles, perWorld);
  }
  const key = `${goal.x.toFixed(2)},${goal.z.toFixed(2)},${world.halfSize.toString()}`;
  const cached = perWorld.get(key);
  if (cached) return cached;

  const grid = gridFor(world);
  // 64-bit, so a stored distance is exactly the one compared against it below. (With 32-bit
  // storage the rounding made the search skip cells and wall off parts of the garden.)
  const field = new Float64Array(grid.size * grid.size).fill(Infinity);
  const start = nearestFree(grid, cellOf(grid, goal));
  if (start >= 0) {
    field[start] = 0;
    const heap = createHeap();
    heap.push(start, 0);
    while (heap.size > 0) {
      const { cell, cost } = heap.pop();
      if (cost > (field[cell] ?? Infinity)) continue;
      forEachNeighbour(grid, cell, (next, step) => {
        const through = cost + step;
        if (through < (field[next] ?? Infinity)) {
          field[next] = through;
          heap.push(next, through);
        }
      });
    }
  }
  if (perWorld.size >= MAX_FIELDS) perWorld.clear();
  perWorld.set(key, field);
  return field;
}

/** Whether the pet can walk straight from `a` to `b` without touching anything. */
export function lineIsClear(world: World, a: Vec2, b: Vec2): boolean {
  const grid = gridFor(world);
  const steps = Math.max(1, Math.ceil(distance(a, b) / (CELL / 2)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    if (Math.abs(p.x) > grid.halfSize || Math.abs(p.z) > grid.halfSize) return false;
    if (grid.blocked[cellOf(grid, p)]) return false;
  }
  return true;
}

/** Whether the pet can stand at a point. */
export function isWalkable(world: World, p: Vec2): boolean {
  const grid = gridFor(world);
  if (Math.abs(p.x) > grid.halfSize || Math.abs(p.z) > grid.halfSize) return false;
  return !grid.blocked[cellOf(grid, p)];
}

/**
 * How far it is to walk from one place to another, around obstacles (Infinity if there's no
 * way through). Cheap: a lookup on the destination's distance map, so the scorer can ask
 * about every option at every decision.
 */
export function travelDistance(world: World, from: Vec2, to: Vec2): number {
  if (lineIsClear(world, from, to)) return distance(from, to);
  const grid = gridFor(world);
  const field = distanceField(world, to);
  const cell = nearestFree(grid, cellOf(grid, from));
  if (cell < 0) return Infinity;
  const onMap = field[cell] ?? Infinity;
  return Number.isFinite(onMap) ? onMap + distance(from, centreOf(grid, cell)) : Infinity;
}

/**
 * A route from one place to another, around obstacles, or null if there's no way through.
 * Goes straight there when nothing's in the way.
 */
export function routeTo(world: World, from: Vec2, to: Vec2): Route | null {
  if (lineIsClear(world, from, to)) return { waypoints: [to], length: distance(from, to) };

  const grid = gridFor(world);
  const field = distanceField(world, to);
  let cell = nearestFree(grid, cellOf(grid, from));
  if (cell < 0 || !Number.isFinite(field[cell] ?? Infinity)) return null;

  // Walk downhill on the distance map to the destination.
  const cells: Vec2[] = [];
  for (let guard = 0; guard < grid.size * grid.size && (field[cell] ?? 0) > 0; guard++) {
    let best = cell;
    let bestValue = field[cell] ?? Infinity;
    forEachNeighbour(grid, cell, (next, step) => {
      const value = (field[next] ?? Infinity) + step * 1e-3;
      if (value < bestValue) {
        best = next;
        bestValue = value;
      }
    });
    if (best === cell) break;
    cell = best;
    cells.push(centreOf(grid, cell));
  }

  // Straighten it: from each point, carry on in a straight line as far as stays clear.
  const points = [from, ...cells, to];
  const waypoints: Vec2[] = [];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let next = anchor + 1;
    const start = points[anchor];
    while (next + 1 < points.length) {
      const further = points[next + 1];
      if (!start || !further || !lineIsClear(world, start, further)) break;
      next++;
    }
    const point = points[next];
    if (point) waypoints.push(point);
    anchor = next;
  }

  let length = 0;
  let previous = from;
  for (const point of waypoints) {
    length += distance(previous, point);
    previous = point;
  }
  return { waypoints, length };
}
