import {
  createStarterWorld,
  distance,
  HOME,
  localOffset,
  overlapsObstacle,
  railwayCovers,
  scale,
  type Point,
} from "@wubbo/brain";
import { InstancedMesh, MeshStandardMaterial, type Object3D } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { grassTufts } from "./grass-layout.ts";
import { layOutStreets, STONE_DEPTH, STONE_WIDTH } from "./street-layout.ts";
import { createStreets } from "./streets.ts";

const world = createStarterWorld();
const plan = layOutStreets(world);

describe("the village lanes", () => {
  it("joins every cottage and the station to the square without duplicate or isolated stones", () => {
    // Half-width columns put alternating rows on the same integer grid.
    const key = (x: number, y: number) => x + 1000 * y;
    const cells = new Map<number, Point>();
    for (const { at } of plan.stones) {
      const { east, north } = localOffset(HOME, at);
      cells.set(key(Math.round((2 * east) / STONE_WIDTH), Math.round(north / STONE_DEPTH)), at);
    }
    expect(cells.size).toBe(plan.stones.length);
    const paved = new Set<number>([key(0, 0)]);
    for (const cell of paved) {
      for (const step of [2, -2, 999, -999, 1001, -1001]) {
        if (cells.has(cell + step)) paved.add(cell + step);
      }
    }
    expect(paved.size).toBe(cells.size);
    for (const o of world.objects.filter((o) => o.name === "cottage" || o.id === "station-town")) {
      expect(
        plan.stones.some((s) => distance(s.at, o.position) < 0.3),
        o.id,
      ).toBe(true);
    }
  });

  it("keeps posts off the paths and railway and away from doors and other posts", () => {
    const railway = railwayCovers(world);
    expect(plan.lamps.length).toBeGreaterThan(10);
    expect(plan.lamps).toEqual(world.obstacles.filter((o) => o.kind === "streetlamp"));
    const otherObstacles = world.obstacles.filter((o) => o.kind !== "streetlamp");
    for (const post of plan.lamps) {
      expect(railway(post.at, 1)).toBe(false);
      expect(overlapsObstacle(otherObstacles, post.at, 1)).toBe(false);
      expect(plan.stones.some((s) => distance(s.at, post.at) < 0.45)).toBe(false);
      expect(plan.lamps.some((l) => l !== post && distance(l.at, post.at) < 6.9)).toBe(false);
      expect(
        world.objects.some((o) => o.name === "cottage" && distance(post.at, o.position) < 2.6),
      ).toBe(false);
    }
  });

  it("leaves grass at the pet's hiding spots and keeps the cobbles clear", () => {
    expect(world.meadows.some((m) => plan.covers(m.at, 1.3))).toBe(false);
    const grown = grassTufts(world, plan.covers);
    expect(grown.length).toBeGreaterThan(0);
    expect(grown.some((t) => plan.covers(t.at, 0.49))).toBe(false);
  });

  it("leaves worlds without a town alone", () => {
    const empty = layOutStreets({ ...world, biomes: undefined });
    expect(empty.stones).toEqual([]);
    expect(empty.lamps).toEqual([]);
    expect(empty.covers(HOME, 1)).toBe(false);
  });
});

describe("street lighting", () => {
  it("batches the town, fades the lamps at dawn and hides everything beyond the horizon", () => {
    const streets = createStreets(plan);
    const batches = streets.group.children.filter(
      (child: Object3D): child is InstancedMesh => child instanceof InstancedMesh,
    );
    expect(batches.length).toBeLessThanOrEqual(5);
    streets.refresh(scale(HOME, 1.05));
    expect(batches.some((b) => b.count === plan.stones.length)).toBe(true);
    const materials = batches.flatMap((b) => b.material);
    const glass = materials.find((m) => m instanceof MeshStandardMaterial && m.emissive.r > 0);
    if (!(glass instanceof MeshStandardMaterial)) throw new Error("Missing lantern glass");
    const glow = materials.filter((m) => m.transparent);
    expect(glow.length).toBeGreaterThan(0);
    streets.setNight(1);
    const night = glass.emissiveIntensity;
    expect(glow.every((m) => m.visible && !m.depthWrite)).toBe(true);
    streets.setNight(0.5);
    expect(glass.emissiveIntensity).toBeGreaterThan(0);
    expect(glass.emissiveIntensity).toBeLessThan(night);
    streets.setNight(0);
    expect(glass.emissiveIntensity).toBe(0);
    expect(glow.every((m) => !m.visible)).toBe(true);
    streets.refresh(scale(HOME, -1.05));
    expect(batches.every((b) => b.count === 0)).toBe(true);
  });
});
