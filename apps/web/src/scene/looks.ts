import {
  FORMS,
  NEWBORN_LOOKS,
  GROWTH_NIGHTS,
  MAX_TRAIT,
  type Form,
  type Looks,
} from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { mergedMesh, type Part } from "./paint.ts";

const mint = new THREE.Color("#7fd6c2");
const coats: Record<Form, string> = {
  tide: "#48c6dd",
  bloom: "#97d870",
  sun: "#ffae56",
  frost: "#a4c8ff",
  cloud: "#ecb6d3",
  comet: "#a796ed",
};

/** A soft oval in the blob's local frame, front facing +z. */
function oval(
  colour: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  angle = 0,
): Part {
  return {
    colour,
    geometry: new THREE.SphereGeometry(1, 16, 12).scale(w, h, d).rotateZ(angle).translate(x, y, z),
  };
}

function star(x: number, y: number, z: number, r: number): Part {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const length = i % 2 === 0 ? r : 0.49 * r;
    const px = Math.sin(a) * length;
    const py = Math.cos(a) * length;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  return {
    colour: "#ffe888",
    geometry: new THREE.ExtrudeGeometry(shape, {
      depth: r * 0.16,
      bevelThickness: r * 0.09,
      bevelSize: r * 0.07,
      bevelSegments: 3,
    }).translate(x, y, z),
  };
}

const sides = [-1, 1];
const cream = "#fff3d4";
const ice = "#ecfbff";

/** Small features have their own roots so they grow out of the skin over several sleeps. */
function feature(kind: Form) {
  const parts: Part[] = [];
  switch (kind) {
    case "sun":
      for (const side of sides) {
        for (const [x, y] of [
          [0.28, 0.43],
          [0.355, 0.397],
          [0.41, 0.456],
        ] as const) {
          const z = 0.6 * Math.sqrt(1 - (x / 0.63) ** 2 - ((y - 0.528) / 0.528) ** 2);
          parts.push(oval("#aa5938", side * x, y, z, 0.021, 0.021, 0.021));
        }
      }
      break;
    case "tide":
      for (const side of sides) {
        for (let i = 0; i < 3; i++)
          parts.push(
            oval(
              i === 1 ? "#48bbc6" : "#338fac",
              side * (0.68 - i * 0.025),
              0.8 - i * 0.105,
              -0.02,
              0.235 - i * 0.025,
              0.084,
              0.085,
              side * (0.64 - i * 0.32),
            ),
          );
      }
      break;
    case "bloom":
      parts.push(oval("#448647", 0, 1.1, 0, 0.026, 0.135, 0.026));
      for (const s of sides)
        parts.push(
          oval(s === 1 ? "#a3d845" : "#60ae4a", s * 0.125, 1.22, 0, 0.175, 0.073, 0.085, s * 0.43),
        );
      break;
    case "frost":
      for (const s of sides)
        parts.push(oval(ice, 0.365 * s, 0.972, 0, 0.1, 0.175, 0.12, -s * 0.43));
      break;
    case "cloud":
      for (const s of sides) parts.push(oval(cream, s * 0.09, 0.5, -0.65, 0.16, 0.17, 0.17));
      parts.push(oval("#fffafa", 0, 0.62, -0.65, 0.16, 0.16, 0.16));
      break;
    case "comet":
      parts.push(star(0, 0.84, 0.49, 0.08));
      break;
  }
  return mergedMesh(parts);
}

/** Larger silhouettes for mature forms. Keep the centre clear for the original face. */
function grown(form: Form) {
  const parts: Part[] = [];
  switch (form) {
    case "tide":
      for (const s of sides) {
        for (let i = 0; i < 3; i++) {
          const x = s * (0.69 + i * 0.018);
          parts.push(
            oval(
              ["#326aaf", "#48adcd", "#8af3da"][i] ?? ice,
              x,
              0.88 - i * 0.148,
              -0.03,
              0.33 - i * 0.04,
              0.108,
              0.1,
              s * (0.8 - i * 0.42),
            ),
          );
        }
        parts.push(oval(ice, s * 0.46, 0.61, 0.398, 0.033, 0.032, 0.031));
        parts.push(oval("#57d4d4", s * 0.15, 0.72, -0.91, 0.245, 0.095, 0.085, s * 0.61));
      }
      parts.push(
        oval("#3598b5", 0, 0.4, -0.66, 0.165, 0.15, 0.37),
        oval("#3598b5", 0, 0.544, -0.91, 0.11, 0.15, 0.12),
      );
      break;
    case "bloom":
      for (const s of sides) {
        parts.push(oval("#519e53", s * 0.29, 1.04, -0.04, 0.32, 0.108, 0.15, s * 0.53));
        parts.push(oval("#86cc46", s * 0.47, 0.283, 0.18, 0.245, 0.095, 0.15, s * 0.34));
      }
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        parts.push(
          oval(
            i % 2 === 0 ? "#ff809d" : "#ffb0bd",
            0.143 * Math.sin(a),
            1.14 + 0.143 * Math.cos(a),
            0.144,
            0.104,
            0.142,
            0.072,
            -a,
          ),
        );
      }
      parts.push(oval("#ffda54", 0, 1.14, 0.216, 0.119, 0.115, 0.089));
      break;
    case "sun":
      for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI) / 7;
        parts.push(
          oval(
            i % 2 === 0 ? "#f78236" : "#ffca46",
            0.56 * Math.sin(a),
            0.63 + 0.39 * Math.cos(a),
            -0.17,
            0.135,
            0.245,
            0.13,
            -a,
          ),
        );
      }
      parts.push(
        oval("#f77e32", 0, 0.56, -0.76, 0.16, 0.23, 0.22, -0.28),
        oval("#ffd344", 0.043, 0.765, -0.76, 0.1, 0.16, 0.115, -0.44),
      );
      break;
    case "frost":
      for (const s of sides) {
        parts.push({
          colour: "#6c8ee2",
          geometry: new THREE.OctahedronGeometry(1)
            .scale(0.147, 0.332, 0.15)
            .rotateZ(-s * 0.38)
            .translate(s * 0.352, 1.04, -0.09),
        });
        parts.push({
          colour: "#89e9fc",
          geometry: new THREE.OctahedronGeometry(1)
            .scale(0.09, 0.19, 0.09)
            .rotateZ(-s * 0.94)
            .translate(s * 0.494, 1, -0.084),
        });
        for (let i = 0; i < 3; i++)
          parts.push(
            oval(
              ice,
              s * (0.52 - i * 0.16),
              0.31 - i * 0.056,
              0.155 + i * 0.155,
              0.18,
              0.145,
              0.156,
            ),
          );
      }
      break;
    case "cloud":
      for (const s of sides) {
        parts.push(oval("#c888b2", s * 0.625, 0.64, -0.035, 0.19, 0.47, 0.19, s * 0.3));
        parts.push(oval("#ffdfdf", s * 0.672, 0.58, 0.089, 0.12, 0.33, 0.093, s * 0.3));
      }
      for (let i = -2; i <= 2; i++)
        parts.push(oval("#fff2ee", i * 0.153, 1.026 - i * i * 0.033, 0.085, 0.145, 0.143, 0.15));
      break;
    case "comet":
      for (const s of sides) {
        for (let i = 0; i < 3; i++)
          parts.push(
            oval(
              i === 1 ? "#aa98ed" : "#765cbf",
              s * (0.69 - i * 0.023),
              0.76 - 0.14 * i,
              -0.21,
              0.38 - 0.043 * i,
              0.116,
              0.121,
              s * (0.83 - 0.24 * i),
            ),
          );
        parts.push(oval("#ffe888", s * 0.813, 0.891, -0.099, 0.117, 0.026, 0.039, s * 0.83));
      }
      parts.push(
        oval("#765cbf", 0.36, 0.39, -0.55, 0.53, 0.054, 0.06, 0.16),
        star(0.825, 0.48, -0.55, 0.16),
      );
      break;
  }
  return mergedMesh(parts);
}

/** Expose the visible traits separately so changes to the simulation can be tested without a GPU. */
export function appearance(looks: Looks) {
  const { growth, form } = looks;
  const strength = (path: Form) => (growth[path] ?? 0) / MAX_TRAIT;
  const colour = mint.clone();
  for (const key of FORMS) {
    colour.lerp(new THREE.Color(coats[key]), strength(key) * 0.55);
  }
  if (form) colour.lerp(new THREE.Color(coats[form]), 0.83);
  return {
    colour,
    size: 1 + 0.09 * strength("comet") + (form ? 0.055 : 0),
    roundness: 1 + 0.11 * strength("cloud"),
    roughness: 0.55 - 0.4 * strength("tide"),
    fluff: strength("frost"),
  };
}

function fluffLayer() {
  const parts: Part[] = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 2 * Math.PI;
    const r = 0.065 + 0.022 * (1 + Math.sin(13.3 * i));
    parts.push(oval(ice, 0.597 * Math.sin(a), 0.534 + 0.485 * Math.cos(a), 0, r, r, r));
  }
  return mergedMesh(parts);
}

/** One shared coat for the body and feet. Build each accessory once, on first use. */
export function createLooks(body: THREE.Group, skin: THREE.MeshStandardMaterial) {
  const layer = new THREE.Group();
  body.add(layer);
  const meshes = new Map<string, THREE.Mesh>();
  function show(id: string, build: () => THREE.Mesh) {
    let mesh = meshes.get(id);
    if (!mesh) {
      mesh = build();
      meshes.set(id, mesh);
      mesh.castShadow = true;
      layer.add(mesh);
    }
    mesh.visible = true;
    return mesh;
  }
  let previous = "";
  let style = appearance(NEWBORN_LOOKS);
  let last: Looks | undefined;
  return (looks: Looks) => {
    // A live tick can supply a fresh copy of the same looks every second.
    if (looks === last) return style;
    last = looks;
    const key = JSON.stringify(looks);
    if (key === previous) return style;
    previous = key;
    style = appearance(looks);
    skin.color.copy(style.colour);
    skin.roughness = style.roughness;
    for (const mesh of meshes.values()) mesh.visible = false;
    if (style.fluff > 0) {
      const fluff = show("fluff", fluffLayer);
      const scale = 0.86 + style.fluff * 0.14;
      fluff.scale.setScalar(scale);
      fluff.position.y = 0.53 * (1 - scale);
    }
    for (const { kind, stage } of looks.features) {
      const part = show(kind, () => feature(kind));
      const amount = stage / GROWTH_NIGHTS;
      // Sink new features into the coat so the points of attachment stay put.
      const inset = 1 - amount;
      if (kind === "sun" || kind === "comet") {
        part.position.z = -0.018 * inset;
      } else {
        const scale = 1 - 0.23 * inset;
        part.scale.setScalar(scale);
        part.position.y = 0.53 * (1 - scale);
      }
    }
    const form = looks.form;
    if (form) show("form-" + form, () => grown(form));
    return style;
  };
}
