import * as THREE from "three/webgpu";
import { mergedMesh, type Part } from "./paint.ts";

export const SEAT = 0.31;
export const STROKE_SECONDS = 2.4;
const LOCK = { x: 0.69, y: 0.55, z: 0.35 };
const HANDLE = 0.245;
const BLADE = 1.07;

/** Boat coordinates look aft (+z), as the rower does. The bow travels towards -z.
 * Blades pull through the water towards the stern, then turn flat and return above it. */
export function strokeAt(t: number) {
  const phase = (2 * Math.PI * t) / STROKE_SECONDS;
  const drive = Math.tanh(3 * Math.sin(phase));
  const z = -0.55 * Math.cos(phase);
  const y = -0.36 - 0.235 * drive;
  const x = Math.sqrt(1 - y * y - z * z);
  return {
    direction: { x, y, z },
    feather: ((1 - drive) * Math.PI) / 4,
    lean: -0.205 * z,
    grip: { x: LOCK.x - HANDLE * x, y: LOCK.y - HANDLE * y - SEAT, z: LOCK.z - HANDLE * z },
  };
}

export type Stroke = ReturnType<typeof strokeAt>;

/** Broad red dinghy with a tapered bow, cream gunwales and brass rowlocks. */
function hull() {
  const parts: Part[] = [];
  function layer(y: number, h: number, width: number, depth: number, colour: string) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.72, 1);
    shape.lineTo(0.72, 1);
    shape.lineTo(1, 0.56);
    shape.lineTo(0.99, -0.35);
    shape.lineTo(0.69, -0.81);
    shape.lineTo(0, -1.19);
    shape.lineTo(-0.69, -0.81);
    shape.lineTo(-0.99, -0.35);
    shape.lineTo(-1, 0.56);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
      .rotateX(Math.PI / 2)
      .scale(width, 1, depth)
      .translate(0, y + h, 0);
    parts.push({ geometry, colour });
  }
  layer(-0.14, 0.31, 0.695, 1.04, "#d94845");
  layer(0.17, 0.062, 0.716, 1.06, "#ffdc97");
  layer(0.232, 0.055, 0.729, 1.08, "#ed6153");
  layer(0.287, 0.008, 0.635, 0.96, "#893f34");
  parts.push({
    geometry: new THREE.BoxGeometry(1.34, 0.05, 0.52).translate(0, SEAT - 0.025, 0),
    colour: "#ce874c",
  });
  for (const side of [-1, 1]) {
    parts.push({
      geometry: new THREE.CylinderGeometry(0.036, 0.056, 0.27, 8).translate(
        side * LOCK.x,
        0.415,
        LOCK.z,
      ),
      colour: "#6c4036",
    });
    parts.push({
      geometry: new THREE.SphereGeometry(0.068, 10, 8).translate(side * LOCK.x, LOCK.y, LOCK.z),
      colour: "#ffbb56",
    });
  }
  return mergedMesh(parts);
}

function oar() {
  return mergedMesh([
    {
      geometry: new THREE.CylinderGeometry(0.026, 0.035, 1.29, 9)
        .rotateZ(-Math.PI / 2)
        .translate(0.34, 0, 0),
      colour: "#b76b37",
    },
    {
      geometry: new THREE.SphereGeometry(1, 14, 10)
        .scale(0.26, 0.117, 0.036)
        .translate(BLADE, 0, 0),
      colour: "#ffa346",
    },
    {
      geometry: new THREE.CylinderGeometry(0.04, 0.04, 0.08, 9)
        .rotateZ(-Math.PI / 2)
        .translate(0.831, 0, 0),
      colour: "#fff3c9",
    },
  ]);
}

/** One local frame for hull, oars and rider, so even a turn cannot separate them. */
export function createBoat() {
  const group = new THREE.Group();
  group.add(hull());
  const shaft = new THREE.Vector3();

  const oars = [-1, 1].map((side) => {
    const blade = oar();
    blade.name = "oar";
    blade.position.set(side * LOCK.x, LOCK.y, LOCK.z);
    const ripple = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: "#defbff", transparent: true, depthWrite: false }),
    );
    group.add(blade, ripple);
    return { side, blade, ripple };
  });
  return {
    group,
    row({ direction, feather }: Stroke) {
      for (const { side, blade, ripple } of oars) {
        shaft.set(side * direction.x, direction.y, direction.z);
        blade.rotation.set(
          side * feather,
          Math.atan2(-shaft.z, shaft.x),
          Math.asin(shaft.y),
          "YZX",
        );
        ripple.position.copy(blade.position).addScaledVector(shaft, BLADE);
        const depth = Math.max(0, Math.min(1, (0.11 - ripple.position.y) * 6));
        ripple.visible = depth > 0;
        ripple.position.y = 0.012;
        ripple.scale.set(0.16 + depth * 0.12, 1, 0.13 + depth * 0.08);
        ripple.material.opacity = depth * 0.76;
      }
    },
  };
}
