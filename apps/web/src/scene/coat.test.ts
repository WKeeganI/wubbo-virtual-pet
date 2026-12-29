import {
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  Scene,
  Vector3,
} from "three/webgpu";
import { describe, expect, it } from "vitest";
import { previewNights } from "../sim/look-preview.ts";
import { coatMaterial } from "./coat.ts";
import { appearance, createLooks } from "./looks.ts";
import { createDaylight, createSky } from "./sky.ts";

describe("coat lighting", () => {
  it("keeps the earned colour and shine and shares one painted material across accessories", () => {
    const skin = coatMaterial();
    const body = new Group();
    const dress = createLooks(body, skin);
    const painted = new Set<MeshStandardNodeMaterial>();
    for (const path of ["tide", "frost", "bloom"] as const) {
      const looks = previewNights(path, "comet").at(-1);
      if (!looks) throw new Error("Missing coat");
      dress(looks);
      expect(skin.color.equals(appearance(looks).colour)).toBe(true);
      expect(skin.roughness).toBeCloseTo(appearance(looks).roughness);
      body.traverseVisible((part) => {
        if (!(part instanceof Mesh)) return;
        if (!(part.material instanceof MeshStandardNodeMaterial))
          throw new Error("Missing coat shading");
        expect(part.material.vertexColors).toBe(true);
        if (!(part.geometry instanceof BufferGeometry)) throw new Error("Missing coat geometry");
        expect(part.geometry.hasAttribute("color")).toBe(true);
        painted.add(part.material);
      });
    }
    expect(painted.size).toBe(1);
    for (const material of [skin, ...painted]) {
      expect(material.colorNode).not.toBeNull();
      expect(material.emissiveNode).not.toBeNull();
      expect(material.fog).toBe(true);
    }
  });

  it.each([12, 19.5, 0])("matches the garden at hour %s after switching presets", (hour) => {
    const scene = new Scene();
    const hemi = new HemisphereLight();
    const sun = new DirectionalLight();
    const sky = createSky(scene, hemi, sun);
    const focus = new Vector3(3, 0, 6);
    sky.update(hour * 3600000, focus);
    const ambient = new HemisphereLight();
    const key = new DirectionalLight();
    const background = new Color();
    const preview = createDaylight(ambient, key);
    preview(8, new Vector3(), background, 1);
    preview(hour, focus, background);
    expect(background).toEqual(scene.background);
    expect(ambient.color).toEqual(hemi.color);
    expect(ambient.groundColor).toEqual(hemi.groundColor);
    expect(ambient.intensity).toBe(hemi.intensity);
    expect(key.position).toEqual(sun.position);
    expect(key.target.position).toEqual(focus);
    expect(key.color).toEqual(sun.color);
    expect(key.intensity).toBe(sun.intensity);
  });

  it("keeps moonlight cool and lets cloud dim the daytime key and fill", () => {
    const hemi = new HemisphereLight();
    const light = new DirectionalLight();
    const sky = new Color();
    const focus = new Vector3();
    const set = createDaylight(hemi, light);
    set(0, focus, sky);
    expect(light.color.b).toBeGreaterThan(light.color.r);
    const night = light.intensity;
    set(12, focus, sky);
    const noon = light.intensity;
    const fill = hemi.intensity;
    expect(noon).toBeGreaterThan(night);
    set(12, focus, sky, 1);
    expect(light.intensity).toBeCloseTo(noon / 2);
    expect(hemi.intensity).toBeCloseTo(fill * 0.75);
    set(19.5, focus, sky);
    expect(light.color.r).toBeGreaterThan(light.color.b);
  });
});
