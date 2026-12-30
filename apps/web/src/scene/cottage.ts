import * as THREE from "three/webgpu";
import { WALL, type BuildingLayout } from "./buildings.ts";
import type { Part } from "./paint.ts";

const TIMBER = "#744439";
const CREAM = "#fff1cc";
const STONE = "#a48978";

// Pair the roof with a contrasting door, shutters and flowers. Repeated palettes get a
// different roof direction on the next trip around the green.
const styles = [
  { plaster: "#ffe5b1", roof: "#ca5142", tiles: "#e76b46", paint: "#238a84", bloom: "#ef5065" },
  { plaster: "#ffdfce", roof: "#415f86", tiles: "#527ba0", paint: "#b64751", bloom: "#ffc044" },
  { plaster: "#f6ebc8", roof: "#387361", tiles: "#539176", paint: "#b96336", bloom: "#ff7b92" },
  { plaster: "#d6eeea", roof: "#995336", tiles: "#bd7243", paint: "#53659d", bloom: "#ffac33" },
  { plaster: "#fbe2cc", roof: "#82536e", tiles: "#a36a84", paint: "#33786d", bloom: "#fff3bd" },
] as const;

/** All in the building's frame, door towards +z. Scenery batches the glass separately for dusk. */
export function cottageParts(layout: BuildingLayout, height: number, index: number) {
  const { width, depth, wallHeight: eaves, doorway } = layout;
  const style = styles[index % styles.length] ?? styles[0];
  const solid: Part[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const add = (colour: string, geometry: THREE.BufferGeometry) => solid.push({ colour, geometry });
  const half = width / 2;
  const front = depth / 2;
  const opening = doorway / 2;
  const doorHeight = Math.min(1.9, eaves - 0.15);
  const panel = half - opening;

  // Leave the full walking gap, including between the two jambs.
  add(style.plaster, box(width, eaves, WALL, 0, eaves / 2, -front + WALL / 2));
  add(
    style.plaster,
    box(doorway, eaves - doorHeight, WALL, 0, (eaves + doorHeight) / 2, front - WALL / 2),
  );
  for (const side of [-1, 1]) {
    const x = side * (opening + panel / 2);
    add(style.plaster, box(panel, eaves, WALL, x, eaves / 2, front - WALL / 2));
    add(style.plaster, box(WALL, eaves, depth - 2 * WALL, side * (half - WALL / 2), eaves / 2, 0));
    add(STONE, box(panel, 0.32, 0.1, x, 0.16, front));
    add(STONE, box(0.1, 0.32, depth, side * half, 0.16, 0));
    for (const end of [-1, 1]) {
      add(TIMBER, box(0.17, eaves, 0.17, side * half, eaves / 2, end * front));
    }
    add(TIMBER, box(0.12, doorHeight, 0.13, side * (opening + 0.06), doorHeight / 2, front));
  }
  add(STONE, box(width, 0.32, 0.1, 0, 0.16, -front));
  add(TIMBER, box(doorway + 0.42, 0.14, 0.21, 0, doorHeight + 0.07, front));

  // The open door stands beside the path to the mat.
  const doorX = -opening - 0.12;
  add(
    style.paint,
    box(0.08, doorHeight, doorway * 0.86, doorX, doorHeight / 2, front + doorway * 0.43),
  );
  for (const y of [0.24, doorHeight - 0.24]) {
    add(TIMBER, box(0.11, 0.09, doorway * 0.8, doorX, y, front + doorway * 0.43));
  }
  add(
    "#ffbf42",
    new THREE.IcosahedronGeometry(0.066).translate(doorX + 0.045, 0.9, front + doorway * 0.76),
  );

  const doorMiddle = front + doorway * 0.43;
  const diamond = (size: number, thickness: number) =>
    new THREE.BoxGeometry(thickness, size, size)
      .rotateX(Math.PI / 4)
      .translate(doorX, doorHeight * 0.65, doorMiddle);
  add(CREAM, diamond(0.39, 0.104));
  glass.push(diamond(0.28, 0.12));

  // Build each window facing outwards, then turn the whole frame onto its wall.
  function windowAt(x: number, z: number, turn: number, flowers: boolean) {
    const y = eaves * 0.59;
    const place = (shape: THREE.BufferGeometry) => shape.rotateY(turn).translate(x, y, z);
    add(TIMBER, place(box(0.92, 0.88, 0.09, 0, 0, 0.03)));
    glass.push(place(box(0.77, 0.72, 0.04, 0, 0, 0.08)));
    add(CREAM, place(box(0.045, 0.76, 0.05, 0, 0, 0.098)));
    add(CREAM, place(box(0.8, 0.045, 0.05, 0, 0, 0.099)));
    for (const side of [-1, 1]) {
      add(style.paint, place(box(0.17, 0.79, 0.08, side * 0.56, 0, 0.04)));
    }
    add(CREAM, place(box(1.04, 0.075, 0.21, 0, -0.44, 0.08)));
    if (!flowers) return;
    add("#ae5a3f", place(box(0.95, 0.19, 0.26, 0, -0.55, 0.14)));
    add("#d88455", place(box(1, 0.07, 0.29, 0, -0.47, 0.15)));
    for (let i = -2; i <= 2; i++) {
      const leaf = new THREE.IcosahedronGeometry(0.14).scale(1, 0.7, 0.85);
      add(i % 2 ? "#49834b" : "#6aab44", place(leaf.translate(i * 0.19, -0.39, 0.17)));
      const flower = new THREE.DodecahedronGeometry(0.081).translate(
        i * 0.19,
        i % 2 ? -0.34 : -0.29,
        0.23,
      );
      add(i % 2 ? "#ffda61" : style.bloom, place(flower));
    }
  }
  for (const side of [-1, 1]) {
    windowAt(side * (opening + panel / 2), front, 0, true);
    windowAt(side * half, 0, (side * Math.PI) / 2, false);
  }
  windowAt(0, -front, Math.PI, false);

  // A low picket planter tucked under a side window. Keep it within the 35 cm that a
  // walker's centre already stays away from a wall, leaving the paths between houses clear.
  const gardenSide = index % 2 ? -1 : 1;
  const alongWall = (shape: THREE.BufferGeometry) =>
    shape.rotateY((gardenSide * Math.PI) / 2).translate(gardenSide * half, 0, 0);
  add(TIMBER, alongWall(box(1.84, 0.22, 0.24, 0, 0.08, 0.13)));
  for (let i = -3; i <= 3; i++) {
    const bush = new THREE.IcosahedronGeometry(0.21).scale(1, i % 2 ? 0.94 : 1.3, 0.72);
    add(i % 2 ? "#4e954e" : "#75ae50", alongWall(bush.translate(i * 0.26, 0.27, 0.15)));
  }
  add(CREAM, alongWall(box(1.86, 0.085, 0.06, 0, 0.2, 0.26)));
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.21;
    add(CREAM, alongWall(box(0.14, 0.38, 0.06, x, 0.15, 0.3)));
    const point = new THREE.ConeGeometry(0.1, 0.1, 4).rotateY(Math.PI / 4).scale(1, 1, 0.43);
    add(CREAM, alongWall(point.translate(x, 0.39, 0.3)));
  }

  // A plaster gable beneath overlapping courses of tiles. Work along z for both roof
  // directions so the end trim and round attic windows always follow the pitch.
  const crosswise = index % 2 === 1;
  const run = crosswise ? front : half;
  const length = crosswise ? width : depth;
  const rise = height - eaves;
  const angle = Math.atan2(rise, run);
  const slope = Math.hypot(run, rise) + 0.22;
  const turnRoof = (shape: THREE.BufferGeometry) =>
    crosswise ? shape.rotateY(Math.PI / 2) : shape;
  const gable = new THREE.CylinderGeometry(1, 1, length, 3)
    .rotateX(-Math.PI / 2)
    .scale(run / Math.cos(Math.PI / 6), rise / 1.5, 1)
    .translate(0, eaves + rise / 3, 0);
  add(style.plaster, turnRoof(gable));
  for (const side of [-1, 1]) {
    const end = (side * length) / 2;
    add(TIMBER, turnRoof(box(2 * run + 0.18, 0.13, 0.17, 0, eaves, end)));
    const round = (radius: number, offset: number) =>
      turnRoof(
        new THREE.CylinderGeometry(radius, radius, 0.08, 12)
          .rotateX(Math.PI / 2)
          .translate(0, eaves + rise * 0.44, end + side * offset),
      );
    add(TIMBER, round(0.32, 0.03));
    glass.push(round(0.235, 0.055));
    add(CREAM, turnRoof(box(0.04, 0.49, 0.05, 0, eaves + rise * 0.44, end + side * 0.1)));
    add(CREAM, turnRoof(box(0.49, 0.04, 0.05, 0, eaves + rise * 0.44, end + side * 0.102)));
    const pitched = (shape: THREE.BufferGeometry) =>
      turnRoof(shape.rotateZ(-side * angle).translate(0, height, 0));
    const rows = 6;
    for (let i = 0; i < rows; i++) {
      const tile = new THREE.BoxGeometry(slope / rows + 0.04, 0.12, length + 0.5)
        .rotateZ(side * 0.06)
        .translate((side * (i + 0.5) * slope) / rows, 0.046, 0);
      add(i % 2 ? style.roof : style.tiles, pitched(tile));
    }
    for (const edge of [-1, 1]) {
      add(
        CREAM,
        pitched(box(slope, 0.16, 0.09, (side * slope) / 2, 0, edge * (length / 2 + 0.25))),
      );
    }
  }
  add(style.roof, turnRoof(box(0.25, 0.19, length + 0.64, 0, height + 0.07, 0)));
  const chimney = (w: number, h: number, y: number) =>
    turnRoof(box(w, h, w, (index % 3 ? -1 : 1) * run * 0.56, y, -length * 0.27));
  add("#ac5641", chimney(0.43, rise + 0.19, eaves + (rise + 0.19) / 2));
  add("#713e37", chimney(0.55, 0.12, height + 0.19));
  add("#452f32", chimney(0.32, 0.035, height + 0.25));

  return { solid, glass };
}
