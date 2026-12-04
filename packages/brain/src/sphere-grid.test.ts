import { describe, expect, it } from "vitest";
import { distance, lengthOf, pointAt, randomPoint } from "./planet.ts";
import { createRng } from "./rng.ts";
import { cellAt, cellSize, centreOf, createSphereGrid, forEachNeighbour } from "./sphere-grid.ts";

describe("the grid over the planet", () => {
  const grid = createSphereGrid(20, 64);

  it("has 6 faces of 64 × 64 cells, every centre on the surface", () => {
    expect(grid.count).toBe(6 * 64 * 64);
    for (let cell = 0; cell < grid.count; cell += 997) {
      expect(lengthOf(centreOf(grid, cell))).toBeCloseTo(20);
    }
  });

  it("cells are about half a metre across, nowhere much smaller or bigger", () => {
    expect(cellSize(grid)).toBeCloseTo(0.49, 2);
    let smallest = Infinity;
    let biggest = 0;
    for (let cell = 0; cell < grid.count; cell++) {
      forEachNeighbour(grid, cell, (_next, metres) => {
        smallest = Math.min(smallest, metres);
        biggest = Math.max(biggest, metres);
      });
    }
    expect(smallest).toBeGreaterThan(0.3);
    expect(biggest).toBeLessThan(1.0); // diagonals included
  });

  it("every cell's centre falls in that cell", () => {
    for (let cell = 0; cell < grid.count; cell++) {
      if (cellAt(grid, centreOf(grid, cell)) !== cell) throw new Error(`cell ${cell.toString()}`);
    }
  });

  it("a point falls in the cell whose centre is nearest (or close to it)", () => {
    const rng = createRng(3);
    for (let n = 0; n < 500; n++) {
      const p = randomPoint(rng, 20);
      expect(distance(p, centreOf(grid, cellAt(grid, p)))).toBeLessThan(cellSize(grid));
    }
  });

  it("every cell has 7 or 8 neighbours, all close by, even across the cube's edges", () => {
    for (let cell = 0; cell < grid.count; cell++) {
      let count = 0;
      forEachNeighbour(grid, cell, (next, metres) => {
        count++;
        if (next === cell || metres > 1) throw new Error(`bad neighbour of ${cell.toString()}`);
      });
      if (count < 7) throw new Error(`cell ${cell.toString()} has ${count.toString()} neighbours`);
    }
  });

  it("neighbours go both ways", () => {
    for (let cell = 0; cell < grid.count; cell += 7) {
      forEachNeighbour(grid, cell, (next) => {
        const back: number[] = [];
        forEachNeighbour(grid, next, (other) => back.push(other));
        if (!back.includes(cell)) {
          throw new Error(`${next.toString()} doesn't lead back to ${cell.toString()}`);
        }
      });
    }
  });

  it("the poles and the cube's corners are covered like anywhere else", () => {
    for (const p of [
      pointAt(20, Math.PI / 2, 0),
      pointAt(20, -Math.PI / 2, 0),
      { x: 1, y: 1, z: 1 },
    ]) {
      const cell = cellAt(grid, p);
      expect(cell).toBeGreaterThanOrEqual(0);
      expect(cell).toBeLessThan(grid.count);
    }
  });
});
