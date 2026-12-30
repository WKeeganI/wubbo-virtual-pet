import { localOffset, PLANET_RADIUS, STARTER_BIOMES } from "@wubbo/brain";
import { Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { triangles } from "./flowers.ts";
import { lakeWater, WATERLINE } from "./lake-water.ts";
import { broadleafCrown, palmCrown, pineCrown } from "./trees.ts";

describe("tree crowns", () => {
  it.each([
    { kind: "broadleaf", geometry: broadleafCrown(), reach: 0.39, height: 1, trunk: 0.59 },
    { kind: "pine", geometry: pineCrown(false), reach: 0.28, height: 1, trunk: 0.43 },
    { kind: "snowy pine", geometry: pineCrown(true), reach: 0.28, height: 1, trunk: 0.43 },
    { kind: "palm", geometry: palmCrown(), reach: 2.4, height: 1.4, trunk: 0 },
  ])(
    "keeps each $kind crown in one light batch, touching its trunk and inside its viewing bounds",
    ({ geometry, reach, height, trunk }) => {
      expect(triangles(geometry)).toBeLessThan(180);
      expect(geometry.groups).toHaveLength(0);
      const points = geometry.getAttribute("position");
      const colours = geometry.getAttribute("color");
      expect(colours.count).toBe(points.count);
      const palette = new Set<number>();
      let widest = 0;
      for (let i = 0; i < points.count; i++) {
        widest = Math.max(widest, Math.hypot(points.getX(i), points.getZ(i)));
        palette.add(colours.getY(i));
      }
      expect(palette.size).toBeGreaterThan(2);
      expect(widest).toBeLessThanOrEqual(reach + 0.001);
      geometry.computeBoundingBox();
      expect(geometry.boundingBox?.min.y).toBeLessThan(trunk);
      expect(geometry.boundingBox?.max.y).toBeLessThanOrEqual(height);
    },
  );
});

describe("lake water", () => {
  it.each(STARTER_BIOMES.lakes)(
    "maps the $radius m lake in metres at the boat's waterline",
    (lake) => {
      const { geometry, material } = lakeWater(lake);
      expect(material.colorNode).not.toBeNull();
      const points = geometry.getAttribute("position");
      const normals = geometry.getAttribute("normal");
      const uv = geometry.getAttribute("uv");
      expect(uv.count).toBe(points.count);
      let reach = 0;
      let error = 0;
      let alignment = 1;
      for (let i = 0; i < points.count; i++) {
        const at = new Vector3().fromBufferAttribute(points, i);
        const normal = new Vector3().fromBufferAttribute(normals, i);
        const { east, north } = localOffset(lake.at, at);
        reach = Math.max(reach, Math.hypot(east, north));
        error = Math.max(
          error,
          Math.abs(at.length() - PLANET_RADIUS - WATERLINE),
          Math.abs(east - uv.getX(i)),
          Math.abs(north - uv.getY(i)),
        );
        alignment = Math.min(alignment, at.normalize().dot(normal));
      }
      expect(error).toBeLessThan(0.0001);
      expect(reach).toBeCloseTo(lake.radius + 0.6, 4);
      expect(alignment).toBeGreaterThan(0.99);
    },
  );
});
