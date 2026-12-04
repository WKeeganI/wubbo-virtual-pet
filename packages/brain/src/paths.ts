import { between, distance, dot, lengthOf, localOffset, normalise, type Point } from "./planet.ts";
import {
  cellAt,
  centreOf,
  createSphereGrid,
  forEachNeighbour as forEachCellNeighbour,
  type SphereGrid,
} from "./sphere-grid.ts";
import type { Obstacle, World } from "./world.ts";

/*
 * Finding the way around trees, rocks and buildings, anywhere on the planet.
 *
 * The planet's surface is cut into small cells (a cube-sphere grid, sphere-grid.ts); a cell
 * is blocked if the pet (a circle of `CLEARANCE` metres) would overlap an obstacle there. For
 * each place the pet might head to, a "distance map" records how far every cell is from it,
 * walking around obstacles (Dijkstra's algorithm). Finding a route is then just walking
 * downhill on that map, and the zig-zag of cells is straightened into a few direct legs.
 * "Straight" on a ball means along a great circle, the shortest way over the surface.
 *
 * The maps are worked out once per destination and remembered (in WeakMaps keyed by the
 * world's obstacle list, so nothing outlives the world it was made for). That keeps the
 * brain fast enough to simulate weeks: most decisions are a lookup.
 */

/** Roughly how big a grid cell is, metres. */
export const CELL = 0.5;
/** How wide the pet is for getting round things: its blob's radius. */
export const CLEARANCE = 0.6;

interface Grid {
  readonly cells: SphereGrid;
  /** 1 where the pet can't stand. */
  readonly blocked: Uint8Array;
}

export interface Route {
  /** Where to walk, in order, ending at the destination. Doesn't include the start. */
  readonly waypoints: readonly Point[];
  /** Metres along the route. */
  readonly length: number;
}

const grids = new WeakMap<readonly Obstacle[], Grid>();
const fields = new WeakMap<readonly Obstacle[], Map<string, Float64Array>>();
/** Destinations remembered per world before starting afresh (the ball keeps moving). */
const MAX_FIELDS = 32;

/**
 * How far a point is from an obstacle's edge, metres along the ground: 0 or less inside it.
 * Boxes are measured in their own frame (across the front, front to back).
 */
export function distanceToObstacle(o: Obstacle, p: Point): number {
  if (o.shape === "circle") return distance(o.at, p) - o.radius;
  const { east, north } = localOffset(o.at, p);
  const sin = Math.sin(o.facing);
  const cos = Math.cos(o.facing);
  const across = east * cos - north * sin; // along the front
  const along = east * sin + north * cos; // towards the front
  const dx = Math.abs(across) - o.halfWidth;
  const dz = Math.abs(along) - o.halfDepth;
  return dx <= 0 && dz <= 0 ? Math.max(dx, dz) : Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
}

/** How far an obstacle reaches from its middle, metres (a box's corner). */
function reachOf(o: Obstacle): number {
  return o.shape === "circle" ? o.radius : Math.hypot(o.halfWidth, o.halfDepth);
}

/** Whether a point overlaps an obstacle, with `margin` metres to spare. */
export function overlapsObstacle(
  obstacles: readonly Obstacle[],
  p: Point,
  margin: number,
): boolean {
  const up = normalise(p);
  const radius = lengthOf(p);
  for (const o of obstacles) {
    // A quick test first: far away from the obstacle's middle, it can't overlap. (Comparing
    // the angle's cosine avoids any trigonometry for the many obstacles that are far off.)
    const reach = (reachOf(o) + margin) / radius;
    if (dot(up, o.at) / radius < Math.cos(Math.min(Math.PI, reach))) continue;
    if (distanceToObstacle(o, p) < margin) return true;
  }
  return false;
}

/** Cells along each side of each cube face, for cells of about `CELL` metres. */
function gridSize(radius: number): number {
  return Math.max(8, Math.round(((Math.PI / 2) * radius) / CELL));
}

function gridFor(world: World): Grid {
  const cached = grids.get(world.obstacles);
  if (cached?.cells.radius === world.radius) return cached;
  const cells = createSphereGrid(world.radius, gridSize(world.radius));
  const blocked = new Uint8Array(cells.count);
  for (let cell = 0; cell < cells.count; cell++) {
    if (overlapsObstacle(world.obstacles, centreOf(cells, cell), CLEARANCE)) blocked[cell] = 1;
  }
  const grid = { cells, blocked };
  grids.set(world.obstacles, grid);
  return grid;
}

/** The nearest cell the pet can stand in (searching outwards), or -1 if there are none. */
function nearestFree(grid: Grid, cell: number): number {
  if (!grid.blocked[cell]) return cell;
  const seen = new Set([cell]);
  let ring = [cell];
  while (ring.length > 0) {
    const next: number[] = [];
    let best = -1;
    let bestDistance = Infinity;
    const from = centreOf(grid.cells, cell);
    for (const c of ring) {
      forEachCellNeighbour(grid.cells, c, (n) => {
        if (seen.has(n)) return;
        seen.add(n);
        next.push(n);
        if (!grid.blocked[n]) {
          const d = distance(from, centreOf(grid.cells, n));
          if (d < bestDistance) {
            best = n;
            bestDistance = d;
          }
        }
      });
    }
    if (best >= 0) return best;
    ring = next;
  }
  return -1;
}

/** Calls `visit` for each neighbour the pet can step to, with the metres to it. */
function forEachNeighbour(grid: Grid, cell: number, visit: (next: number, cost: number) => void) {
  forEachCellNeighbour(grid.cells, cell, (next, metres) => {
    if (!grid.blocked[next]) visit(next, metres);
  });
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
function distanceField(world: World, goal: Point): Float64Array {
  let perWorld = fields.get(world.obstacles);
  if (!perWorld) {
    perWorld = new Map();
    fields.set(world.obstacles, perWorld);
  }
  const key = `${goal.x.toFixed(2)},${goal.y.toFixed(2)},${goal.z.toFixed(2)}`;
  const cached = perWorld.get(key);
  if (cached) return cached;

  const grid = gridFor(world);
  // 64-bit, so a stored distance is exactly the one compared against it below. (With 32-bit
  // storage the rounding made the search skip cells and wall off parts of the garden.)
  const field = new Float64Array(grid.cells.count).fill(Infinity);
  const start = nearestFree(grid, cellAt(grid.cells, goal));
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

/** Whether the pet can walk straight (along a great circle) from `a` to `b` without touching anything. */
export function lineIsClear(world: World, a: Point, b: Point): boolean {
  const grid = gridFor(world);
  const steps = Math.max(1, Math.ceil(distance(a, b) / (CELL / 2)));
  for (let i = 0; i <= steps; i++) {
    if (grid.blocked[cellAt(grid.cells, between(a, b, i / steps))]) return false;
  }
  return true;
}

/** Whether the pet can stand at a point. */
export function isWalkable(world: World, p: Point): boolean {
  const grid = gridFor(world);
  return !grid.blocked[cellAt(grid.cells, p)];
}

/**
 * How far it is to walk from one place to another, around obstacles (Infinity if there's no
 * way through). Cheap: a lookup on the destination's distance map, so the scorer can ask
 * about every option at every decision.
 */
export function travelDistance(world: World, from: Point, to: Point): number {
  if (lineIsClear(world, from, to)) return distance(from, to);
  const grid = gridFor(world);
  const field = distanceField(world, to);
  const cell = nearestFree(grid, cellAt(grid.cells, from));
  if (cell < 0) return Infinity;
  const onMap = field[cell] ?? Infinity;
  return Number.isFinite(onMap) ? onMap + distance(from, centreOf(grid.cells, cell)) : Infinity;
}

/**
 * A route from one place to another, around obstacles, or null if there's no way through.
 * Goes straight there when nothing's in the way.
 */
export function routeTo(world: World, from: Point, to: Point): Route | null {
  if (lineIsClear(world, from, to)) return { waypoints: [to], length: distance(from, to) };

  const grid = gridFor(world);
  const field = distanceField(world, to);
  let cell = nearestFree(grid, cellAt(grid.cells, from));
  if (cell < 0 || !Number.isFinite(field[cell] ?? Infinity)) return null;

  // Walk downhill on the distance map to the destination.
  const cells: Point[] = [];
  for (let guard = 0; guard < grid.cells.count && (field[cell] ?? 0) > 0; guard++) {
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
    cells.push(centreOf(grid.cells, cell));
  }

  // Straighten it: from each point, carry on in a straight line as far as stays clear.
  const points = [from, ...cells, to];
  const waypoints: Point[] = [];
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
