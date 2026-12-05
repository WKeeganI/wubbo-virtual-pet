import { between, distance, dot, lengthOf, localOffset, normalise, type Point } from "./planet.ts";
import {
  cellAt,
  cellSize,
  centreInto,
  centreOf,
  createSphereGrid,
  neighboursOf,
  type SphereGrid,
} from "./sphere-grid.ts";
import type { Obstacle, World } from "./world.ts";

/*
 * Finding the way around trees, rocks and buildings, anywhere on the planet, however big.
 *
 * The planet's surface is cut into small cells (a cube-sphere grid, sphere-grid.ts); a cell
 * is blocked if the pet (a circle of `CLEARANCE` metres) would overlap an obstacle there. A
 * route is found with A* ("A star"): a search outwards from one end, always trying the cell
 * that looks most promising (distance so far plus the straight-line distance still to go),
 * so it only looks at cells near the actual way rather than the whole planet. The zig-zag of
 * cells it finds is then straightened into a few direct legs. "Straight" on a ball means
 * along a great circle, the shortest way over the surface.
 *
 * Kept lean for a big planet on a small computer: the only thing stored per cell is whether
 * it's blocked (one byte), plus the search's working arrays, allocated once and reused.
 */

/** Roughly how big a grid cell is, metres. */
export const CELL = 0.5;
/** How wide the pet is for getting round things: its blob's radius. */
export const CLEARANCE = 0.6;
/**
 * A search gives up after looking at this many cells: the goal is walled in, or too far
 * round the planet to be worth it. (A typical route looks at a few hundred.)
 */
export const MAX_SEARCH = 80_000;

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

/*
 * Finding the obstacles near a point quickly, with thousands on a big planet: they're sorted
 * into buckets, the cells of a coarse grid (about `BUCKET` metres across), once per list.
 */
const BUCKET = 8;
interface Buckets {
  readonly grid: SphereGrid;
  readonly byCell: ReadonlyMap<number, readonly Obstacle[]>;
  /** The furthest any obstacle reaches from its middle, metres. */
  readonly maxReach: number;
}
const bucketsFor = new WeakMap<readonly Obstacle[], Buckets>();

function bucketsOf(obstacles: readonly Obstacle[]): Buckets | null {
  const first = obstacles[0];
  if (!first) return null;
  const cached = bucketsFor.get(obstacles);
  if (cached) return cached;
  const radius = lengthOf(first.at);
  const grid = createSphereGrid(radius, Math.max(4, Math.round(((Math.PI / 2) * radius) / BUCKET)));
  const byCell = new Map<number, Obstacle[]>();
  let maxReach = 0;
  for (const o of obstacles) {
    const cell = cellAt(grid, o.at);
    const list = byCell.get(cell);
    if (list) list.push(o);
    else byCell.set(cell, [o]);
    maxReach = Math.max(maxReach, reachOf(o));
  }
  const buckets = { grid, byCell, maxReach };
  bucketsFor.set(obstacles, buckets);
  return buckets;
}

/** The obstacles that might come within `metres` of a point (and a few more). */
export function obstaclesNear(
  obstacles: readonly Obstacle[],
  p: Point,
  metres: number,
): readonly Obstacle[] {
  const buckets = bucketsOf(obstacles);
  if (!buckets) return [];
  // Spread out over as many rings of buckets as it takes to cover the distance, plus the
  // furthest any obstacle reaches from the middle it's filed under.
  const rings = Math.ceil((metres + buckets.maxReach) / cellSize(buckets.grid)) + 1;
  const start = cellAt(buckets.grid, p);
  const seen = new Set([start]);
  let ring = [start];
  const found: Obstacle[] = [];
  const next: number[] = [];
  for (let step = 0; step <= rings && ring.length > 0; step++) {
    const following: number[] = [];
    for (const cell of ring) {
      const list = buckets.byCell.get(cell);
      if (list) found.push(...list);
      if (step === rings) continue;
      for (const n of neighboursOf(buckets.grid, cell, next)) {
        if (!seen.has(n)) {
          seen.add(n);
          following.push(n);
        }
      }
    }
    ring = following;
  }
  return found;
}

/** Whether a point overlaps an obstacle, with `margin` metres to spare. */
export function overlapsObstacle(
  obstacles: readonly Obstacle[],
  p: Point,
  margin: number,
): boolean {
  const up = normalise(p);
  const radius = lengthOf(p);
  for (const o of obstaclesNear(obstacles, p, margin)) {
    // A quick test first: far away from the obstacle's middle, it can't overlap.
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
  // Each obstacle stamps the cells it covers, spreading out from its own cell: the work
  // follows how much ground the obstacles cover, not the size of the planet.
  const seen = new Uint32Array(cells.count);
  const neighbours: number[] = [];
  const margin = cellSize(cells) * 1.5;
  world.obstacles.forEach((o, index) => {
    const mark = index + 1;
    const reach = reachOf(o) + CLEARANCE + margin;
    const start = cellAt(cells, o.at);
    seen[start] = mark;
    const queue = [start];
    while (queue.length > 0) {
      const cell = queue.pop() ?? start;
      const centre = centreOf(cells, cell);
      if (distance(centre, o.at) > reach) continue;
      if (distanceToObstacle(o, centre) < CLEARANCE) blocked[cell] = 1;
      for (const n of neighboursOf(cells, cell, neighbours)) {
        if (seen[n] !== mark) {
          seen[n] = mark;
          queue.push(n);
        }
      }
    }
  });
  const grid = { cells, blocked };
  grids.set(world.obstacles, grid);
  return grid;
}

/** The nearest cell the pet can stand in (searching outwards), or -1 if there are none nearby. */
function nearestFree(grid: Grid, cell: number): number {
  if (!grid.blocked[cell]) return cell;
  const from = centreOf(grid.cells, cell);
  const seen = new Set([cell]);
  let ring = [cell];
  const next: number[] = [];
  for (let step = 0; step < 40 && ring.length > 0; step++) {
    const following: number[] = [];
    let best = -1;
    let bestDistance = Infinity;
    for (const c of ring) {
      for (const n of neighboursOf(grid.cells, c, next)) {
        if (seen.has(n)) continue;
        seen.add(n);
        following.push(n);
        if (!grid.blocked[n]) {
          const d = distance(from, centreOf(grid.cells, n));
          if (d < bestDistance) {
            best = n;
            bestDistance = d;
          }
        }
      }
    }
    if (best >= 0) return best;
    ring = following;
  }
  return -1;
}

/**
 * A binary heap of (cell, priority), lowest first, for the search. Typed arrays that grow as
 * needed, and no allocation per push or pop: a search pushes thousands.
 */
function createHeap() {
  let cells = new Int32Array(1024);
  let keys = new Float64Array(1024);
  let size = 0;
  return {
    get size() {
      return size;
    },
    push(cell: number, key: number) {
      if (size === cells.length) {
        const biggerCells = new Int32Array(size * 2);
        biggerCells.set(cells);
        cells = biggerCells;
        const biggerKeys = new Float64Array(size * 2);
        biggerKeys.set(keys);
        keys = biggerKeys;
      }
      // Sift up: move parents down until this one's place is found.
      let i = size++;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        const parentKey = keys[parent] ?? 0;
        if (parentKey <= key) break;
        cells[i] = cells[parent] ?? 0;
        keys[i] = parentKey;
        i = parent;
      }
      cells[i] = cell;
      keys[i] = key;
    },
    /** Takes the lowest off the heap and returns its cell (call only when size > 0). */
    pop(): number {
      const top = cells[0] ?? 0;
      size--;
      if (size > 0) {
        const lastCell = cells[size] ?? 0;
        const lastKey = keys[size] ?? 0;
        // Sift down: move the smaller child up until the last one's place is found.
        let i = 0;
        for (;;) {
          const left = i * 2 + 1;
          if (left >= size) break;
          const right = left + 1;
          const child = right < size && (keys[right] ?? 0) < (keys[left] ?? 0) ? right : left;
          if ((keys[child] ?? 0) >= lastKey) break;
          cells[i] = cells[child] ?? 0;
          keys[i] = keys[child] ?? 0;
          i = child;
        }
        cells[i] = lastCell;
        keys[i] = lastKey;
      }
      return top;
    },
  };
}

/** The search's working arrays, one set per grid, reused by every search. */
interface SearchSpace {
  /** Metres from the search's start (32-bit: see `search`). */
  readonly cost: Float32Array;
  /** Which cell each was reached from. */
  readonly from: Int32Array;
  /** Which search last touched each cell, and which finished with it. */
  readonly touched: Uint32Array;
  readonly done: Uint32Array;
  search: number;
}
const spaces = new WeakMap<Grid, SearchSpace>();

function spaceFor(grid: Grid): SearchSpace {
  let space = spaces.get(grid);
  if (!space) {
    const n = grid.cells.count;
    space = {
      cost: new Float32Array(n),
      from: new Int32Array(n),
      touched: new Uint32Array(n),
      done: new Uint32Array(n),
      search: 0,
    };
    spaces.set(grid, space);
  }
  // Stamping cells with a search number means nothing needs clearing between searches.
  space.search++;
  if (space.search >= 0xffffffff) {
    space.touched.fill(0);
    space.done.fill(0);
    space.search = 1;
  }
  return space;
}

/**
 * The cells of the shortest way from cell `start` to cell `goal` (both included); "no way" if
 * there's none, or "gave up" if it's not found within `MAX_SEARCH` cells (a long way round). The search runs from the goal back to the start:
 * when the goal is walled in (the usual reason there's no way), that's found out quickly.
 *
 * Steps are measured as straight lines between cell centres: for half-metre cells that's the
 * same as along the surface to well under a millimetre, and much cheaper.
 */
function search(
  grid: Grid,
  start: number,
  goal: number,
): { cells: number[]; metres: number } | "no way" | "gave up" {
  const space = spaceFor(grid);
  const mark = space.search;
  const { cells: sphere, blocked } = grid;
  const target = centreInto(sphere, start, new Float64Array(3));
  const here = new Float64Array(3);
  const there = new Float64Array(3);
  const neighbours: number[] = [];
  const straight = (a: Float64Array, b: Float64Array) =>
    Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
  const heap = createHeap();
  space.cost[goal] = 0;
  space.from[goal] = -1;
  space.touched[goal] = mark;
  heap.push(goal, straight(centreInto(sphere, goal, here), target));
  for (let looked = 0; heap.size > 0; looked++) {
    if (looked > MAX_SEARCH) return "gave up";
    const cell = heap.pop();
    if (space.done[cell] === mark) continue;
    space.done[cell] = mark;
    if (cell === start) {
      // Walk the "reached from" links back to the goal: start first.
      const cells: number[] = [];
      for (let c = start; c >= 0; c = space.from[c] ?? -1) cells.push(c);
      return { cells, metres: space.cost[start] ?? 0 };
    }
    const sofar = space.cost[cell] ?? 0;
    centreInto(sphere, cell, here);
    for (const next of neighboursOf(sphere, cell, neighbours)) {
      if (blocked[next] || space.done[next] === mark) continue;
      centreInto(sphere, next, there);
      // Stored and compared at 32 bits, so a stored cost is exactly the one compared against.
      const through = Math.fround(sofar + straight(here, there));
      if (space.touched[next] !== mark || through < (space.cost[next] ?? Infinity)) {
        space.touched[next] = mark;
        space.cost[next] = through;
        space.from[next] = cell;
        // Distance so far plus the straight distance still to go: never more than the real
        // way, so the first time the start comes off the heap, it's by the shortest way.
        heap.push(next, through + straight(there, target));
      }
    }
  }
  return "no way";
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

/** Lengths of recent searches (start cell and destination), so asking twice is free. */
const recent = new WeakMap<Grid, Map<string, number>>();
const RECENT_LIMIT = 512;

/** The search between two points' nearest free cells. */
function searchBetween(grid: Grid, from: Point, to: Point): ReturnType<typeof search> {
  const start = nearestFree(grid, cellAt(grid.cells, from));
  const goal = nearestFree(grid, cellAt(grid.cells, to));
  if (start < 0 || goal < 0) return "no way";
  return search(grid, start, goal);
}

/**
 * When a search gives up (the way is too long to find within `MAX_SEARCH`), the place still
 * counts as reachable, at about this many times the straight distance. Better than stranding
 * the pet far from home because the way back is long.
 */
const DETOUR = 1.5;

/**
 * Further than this, as the crow flies, the way isn't searched for at all: it's counted as
 * reachable at `DETOUR` times the straight distance, like a search that gives up. Searching
 * that far, at every decision, is slow; the way is found properly once the pet is nearer.
 */
const PLANNING_RANGE = 80;

/**
 * How far it is to walk from one place to another, around obstacles (Infinity if there's no
 * way through). Cheap: the straight distance when nothing's in the way (the usual case),
 * otherwise a search, remembered for a while.
 */
export function travelDistance(world: World, from: Point, to: Point): number {
  const straight = distance(from, to);
  if (straight > PLANNING_RANGE) return straight * DETOUR;
  if (lineIsClear(world, from, to)) return straight;
  const grid = gridFor(world);
  let remembered = recent.get(grid);
  if (!remembered) {
    remembered = new Map();
    recent.set(grid, remembered);
  }
  const key = `${cellAt(grid.cells, from).toString()}>${to.x.toFixed(2)},${to.y.toFixed(2)},${to.z.toFixed(2)}`;
  const known = remembered.get(key);
  if (known !== undefined) return known;
  const found = searchBetween(grid, from, to);
  const metres =
    found === "no way"
      ? Infinity
      : found === "gave up"
        ? distance(from, to) * DETOUR
        : found.metres +
          distance(from, centreOf(grid.cells, found.cells[0] ?? 0)) +
          distance(centreOf(grid.cells, found.cells.at(-1) ?? 0), to);
  if (remembered.size >= RECENT_LIMIT) remembered.clear();
  remembered.set(key, metres);
  return metres;
}

/**
 * Which places can be walked to from `from`, at all, however far: the whole stretch of
 * walkable ground joined to it, found once (a flood fill over the grid, a few tens of
 * milliseconds for the whole planet). Exact where `travelDistance` only estimates far off; for
 * checking a layout (tests), not for every decision.
 */
export function reachableFrom(world: World, from: Point): (to: Point) => boolean {
  const grid = gridFor(world);
  const start = nearestFree(grid, cellAt(grid.cells, from));
  const joined = new Uint8Array(grid.cells.count);
  if (start >= 0) {
    joined[start] = 1;
    const queue = [start];
    const neighbours: number[] = [];
    while (queue.length > 0) {
      const cell = queue.pop() ?? start;
      for (const n of neighboursOf(grid.cells, cell, neighbours)) {
        if (joined[n] || grid.blocked[n]) continue;
        joined[n] = 1;
        queue.push(n);
      }
    }
  }
  return (to) => {
    const cell = nearestFree(grid, cellAt(grid.cells, to));
    return cell >= 0 && joined[cell] === 1;
  };
}

/**
 * A route from one place to another, around obstacles, or null if there's no way through.
 * Goes straight there when nothing's in the way.
 */
export function routeTo(world: World, from: Point, to: Point): Route | null {
  const straight = distance(from, to);
  if (straight > PLANNING_RANGE) return { waypoints: [to], length: straight * DETOUR };
  if (lineIsClear(world, from, to)) return { waypoints: [to], length: straight };
  const grid = gridFor(world);
  const found = searchBetween(grid, from, to);
  if (found === "no way") return null;
  // Too far round to find the way: head straight for it, and find the way properly once
  // nearer (the next decision is made from wherever the pet gets to).
  if (found === "gave up") return { waypoints: [to], length: distance(from, to) * DETOUR };
  const cells = found.cells.slice(1).map((cell) => centreOf(grid.cells, cell));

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
