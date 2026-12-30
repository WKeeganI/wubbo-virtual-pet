import { createRng, type Point } from "@wubbo/brain";
import { dot, materialColor, normalView, positionViewDirection } from "three/tsl";
import * as THREE from "three/webgpu";
import { createNearbyBatch } from "./nearby-batch.ts";
import { mergedGeometry, type Part } from "./paint.ts";
import { groundMatrix } from "./planet-frame.ts";
import { STONE_DEPTH, STONE_WIDTH, type StreetPlan } from "./street-layout.ts";

/** A low, chamfered stone. Keep its crown below the doormats and railway sleepers. */
function cobble() {
  const stone = new THREE.CylinderGeometry(0.47, 0.524, 0.026, 8, 1, false, Math.PI / 8);
  // Leave short clipped corners, as on hand-cut rectangular setts.
  const rim = stone.getAttribute("position");
  const wider = (n: number) => (Math.abs(n) < 0.25 ? 1.66 * n : n);
  for (let i = 0; i < rim.count; i++) {
    rim.setXYZ(i, wider(rim.getX(i)), rim.getY(i), wider(rim.getZ(i)));
  }
  stone.scale(STONE_WIDTH, 1, STONE_DEPTH).translate(0, 0.015, 0);
  return mergedGeometry([
    {
      geometry: new THREE.BoxGeometry(STONE_WIDTH, 0.022, STONE_DEPTH).translate(0, -0.005, 0),
      colour: "#887666",
    },
    { geometry: stone, colour: "#ffffff" },
  ]);
}

/** Dark painted ironwork, brass collars and a little copper roof over a six-sided lantern. */
function lampPost() {
  const iron = "#304450";
  const brass = "#ecad55";
  const parts: Part[] = [];
  function band(colour: string, top: number, base: number, y: number, h: number) {
    parts.push({
      colour,
      geometry: new THREE.CylinderGeometry(top, base, h, 6).translate(0, y + h / 2, 0),
    });
  }
  band(iron, 0.2, 0.23, -0.07, 0.24);
  band(brass, 0.17, 0.2, 0.17, 0.055);
  band(iron, 0.1, 0.16, 0.225, 0.42);
  band(iron, 0.065, 0.084, 0.64, 1.48);
  band(brass, 0.11, 0.12, 0.61, 0.07);
  band(brass, 0.1, 0.09, 2.02, 0.12);
  band(iron, 0.26, 0.095, 2.12, 0.15);
  for (let i = 0; i < 6; i++) {
    const bar = new THREE.BoxGeometry(0.035, 0.52, 0.035)
      .rotateX(0.14)
      .translate(0, 2.51, 0.25)
      .rotateY((i * Math.PI) / 3);
    parts.push({ geometry: bar, colour: iron });
  }
  band(iron, 0.36, 0.34, 2.75, 0.06);
  band("#3e807b", 0.055, 0.36, 2.81, 0.21);
  parts.push({
    colour: brass,
    geometry: new THREE.IcosahedronGeometry(0.078).translate(0, 3.035, 0),
  });
  return mergedGeometry(parts);
}

/** Fade amber into black at the rim. Additive blending leaves the stones visible beneath. */
function lightPool() {
  const disc = new THREE.CircleGeometry(2.9, 24).rotateX(-Math.PI / 2).translate(0, 0.035, 0);
  const colours = new THREE.Float32BufferAttribute(
    new Float32Array(disc.getAttribute("position").count * 3),
    3,
  );
  colours.setXYZ(0, 1, 0.53, 0.16);
  disc.setAttribute("color", colours);
  return disc;
}

export function createStreets(plan: StreetPlan) {
  const group = new THREE.Group();
  const rng = createRng(56);
  const paving = plan.stones.map(({ at, facing, border }) => {
    const colour = new THREE.Color(border ? "#ab9077" : "#d7c5a9");
    colour.multiplyScalar(0.79 + rng.next() * 0.38);
    return { at, matrix: groundMatrix(at, facing, 0), colour, height: 0.03, reach: 0.28 };
  });
  const posts = plan.lamps.map(({ at, height }) => ({
    at,
    matrix: groundMatrix(at),
    colour: null,
    height,
    reach: 0.37,
  }));
  const glass = new THREE.MeshStandardMaterial({
    color: "#ffedbc",
    emissive: "#ffae41",
    emissiveIntensity: 0,
  });
  const pool = new THREE.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  // A translucent shell fades out towards its silhouette. All lamps share a single
  // halo pass instead of adding a light to the shading of every surface in town.
  const halo = new THREE.MeshBasicNodeMaterial({
    color: "#ffad4d",
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  halo.colorNode = dot(normalView, positionViewDirection).clamp(0, 1).pow(7).mul(materialColor.rgb);
  const batches = [
    createNearbyBatch(
      cobble(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, flatShading: true }),
      paving,
      { castShadow: false },
    ),
    createNearbyBatch(
      lampPost(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true }),
      posts,
    ),
    createNearbyBatch(
      new THREE.CylinderGeometry(0.28, 0.21, 0.51, 6).translate(0, 2.51, 0),
      glass,
      posts,
      { castShadow: false },
    ),
    createNearbyBatch(
      new THREE.SphereGeometry(1.05, 16, 10).translate(0, 2.51, 0),
      halo,
      posts.map((p) => ({ ...p, height: 3.6, reach: 1.05 })),
      { castShadow: false, maxDistance: 50 },
    ),
    createNearbyBatch(
      lightPool(),
      pool,
      posts.map((p) => ({ ...p, reach: 3 })),
      { castShadow: false },
    ),
  ];
  for (const batch of batches) group.add(batch.mesh);
  return {
    group,
    refresh(eye: Point) {
      for (const batch of batches) batch.refresh(eye);
    },
    setNight(night: number) {
      glass.emissiveIntensity = night * 2;
      halo.opacity = night * 0.42;
      halo.visible = night > 0;
      pool.opacity = night * 0.46;
      pool.visible = night > 0;
    },
  };
}
