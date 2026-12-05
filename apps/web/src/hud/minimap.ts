import {
  obstaclesNear,
  offset,
  type BiomeMap,
  type Obstacle,
  type Point,
  type World,
} from "@wubbo/brain";
import { GROUND_COLOURS } from "../scene/biome-ground.ts";
import { buildingsOf, fromBuildingFrame } from "../scene/buildings.ts";
import { atEdge, fromMap, onMap, toMap, type MapSpot } from "./minimap-maths.ts";

/*
 * The corner map: a small round map of the ground around you, turned so the way you face is
 * up, with Wubbo on it (or at its edge, pointing his way, when he's further off). Drawn on a
 * plain 2D canvas a few times a second: no 3D cost at all.
 */

/** Metres from you to the map's edge. */
const RANGE = 40;
/** How often it's redrawn, milliseconds. */
const REDRAW_MS = 100;
/** The ground is painted by biome in this many squares across the map. */
const GROUND_CELLS = 24;

/** Dots for the round things that grow or lie about, by kind. */
const DOT_COLOURS: Readonly<Record<string, string>> = {
  tree: "#2f6b3a",
  bush: "#4f8a3a",
  rock: "#8b9096",
  palm: "#3fa34d",
  cactus: "#4f8a3a",
  snowpine: "#2f5d46",
};

const COLOURS = {
  meadow: "#b9db7f",
  rock: "#8b9096",
  cottage: "#c98a5e",
  lake: "#4fb8e8",
  house: "#c0504d",
  shed: "#7a5233",
  pond: "#4aa8d8",
  ball: "#e5484d",
  pet: "#7fd6c2",
  you: "#ffffff",
  edge: "rgb(255 255 255 / 0.85)",
} as const;

/** A box obstacle's four corners on the ground (see distanceToObstacle in the brain). */
function boxCorners(box: Extract<Obstacle, { shape: "box" }>): Point[] {
  const sin = Math.sin(box.facing);
  const cos = Math.cos(box.facing);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx = 0, sz = 0]) => {
    // Across the front is (cos, -sin) in east and north; towards the front, (sin, cos).
    const across = sx * box.halfWidth;
    const along = sz * box.halfDepth;
    return offset(box.at, across * cos + along * sin, -across * sin + along * cos);
  });
}

export interface Minimap {
  /**
   * Redraws the map (at most every `REDRAW_MS`) for you at `me` facing `facing` (a compass
   * bearing), with the pet at `pet`, in `world` (the ball moves, so it's passed each time).
   */
  draw(me: Point, facing: number, pet: Point, world: World, nowMs: number): void;
}

/** Adds the corner map to the HUD. */
export function createMinimap(hud: HTMLElement, world: World, biomes: BiomeMap): Minimap {
  const canvas = document.createElement("canvas");
  canvas.className = "minimap";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Map of the ground around you");
  hud.append(canvas);
  const context = canvas.getContext("2d");
  const buildings = buildingsOf(world);
  const lake = world.obstacles.find((o) => o.kind === "lake");
  let lastDrawn = -Infinity;

  return {
    draw(me, facing, pet, current, nowMs) {
      if (!context || nowMs - lastDrawn < REDRAW_MS) return;
      lastDrawn = nowMs;

      // Draw at the screen's real resolution, so it's sharp on a phone.
      const size = canvas.clientWidth;
      // Hidden with the rest of the HUD (H): nothing to draw, and no room to draw it in.
      if (size === 0) return;
      const ratio = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(size * ratio)) {
        canvas.width = Math.round(size * ratio);
        canvas.height = Math.round(size * ratio);
      }
      const half = size / 2;
      const map = (spot: MapSpot): [number, number] => [half + spot.x * half, half - spot.y * half];
      const place = (p: Point) => toMap(me, facing, p, RANGE);
      /** Metres to pixels. */
      const metres = (m: number) => (m / RANGE) * half;

      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, size, size);
      context.save();
      context.beginPath();
      context.arc(half, half, half - 1, 0, Math.PI * 2);
      context.clip();
      // The ground, square by square, in its biome's colour.
      const cell = size / GROUND_CELLS;
      for (let row = 0; row < GROUND_CELLS; row++) {
        for (let column = 0; column < GROUND_CELLS; column++) {
          const spot = {
            x: ((column + 0.5) / GROUND_CELLS) * 2 - 1,
            y: 1 - ((row + 0.5) / GROUND_CELLS) * 2,
          };
          if (Math.hypot(spot.x, spot.y) > 1.1) continue;
          context.fillStyle = GROUND_COLOURS[biomes.at(fromMap(me, facing, spot, RANGE))];
          // A hair over a square, so no seams show between them.
          context.fillRect(column * cell, row * cell, cell + 0.5, cell + 0.5);
        }
      }

      const dot = (p: Point, radius: number, colour: string) => {
        const spot = place(p);
        if (Math.hypot(spot.x, spot.y) > 1.1) return;
        const [x, y] = map(spot);
        context.fillStyle = colour;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      };

      const polygon = (corners: readonly (readonly [number, number])[], colour: string) => {
        context.fillStyle = colour;
        context.beginPath();
        corners.forEach(([x, y], i) => {
          if (i === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.closePath();
        context.fill();
      };

      // The lake: drawn even when its middle is off the map, as its shore may be on it.
      if (lake) {
        const [x, y] = map(place(lake.at));
        context.fillStyle = COLOURS.lake;
        context.beginPath();
        context.arc(x, y, metres(lake.shape === "circle" ? lake.radius : 0), 0, Math.PI * 2);
        context.fill();
      }
      for (const meadow of current.meadows) dot(meadow.at, metres(meadow.radius), COLOURS.meadow);
      const pond = current.objects.find((o) => o.id === "pond");
      if (pond) dot(pond.position, metres(2.3), COLOURS.pond);
      for (const o of obstaclesNear(current.obstacles, me, RANGE)) {
        if (o.kind === "lake") continue;
        if (o.shape === "box") {
          if (o.kind === "cottage")
            polygon(
              boxCorners(o).map((p) => map(place(p))),
              COLOURS.cottage,
            );
          continue;
        }
        const colour = DOT_COLOURS[o.kind] ?? COLOURS.rock;
        dot(o.at, Math.max(1.5, metres(o.radius) * 1.6), colour);
      }
      for (const b of buildings) {
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([sx = 0, sz = 0]) =>
          map(place(fromBuildingFrame(b, (sx * b.width) / 2, (sz * b.depth) / 2))),
        );
        polygon(corners, b.kind === "shed" ? COLOURS.shed : COLOURS.house);
      }
      const ball = current.objects.find((o) => o.id === "ball");
      if (ball) dot(ball.position, 2, COLOURS.ball);

      // North, on the rim: straight up when you face north, and turning as you turn.
      context.fillStyle = COLOURS.edge;
      context.font = "bold 10px system-ui, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      const [nx, ny] = map({ x: Math.sin(-facing) * 0.8, y: Math.cos(-facing) * 0.8 });
      context.fillText("N", nx, ny);

      // The pet: a dot, or an arrow at the edge pointing its way when it's off the map.
      const petSpot = place(pet);
      context.strokeStyle = "#ffffff";
      context.lineWidth = 1.5;
      if (onMap(petSpot)) {
        const [x, y] = map(petSpot);
        context.fillStyle = COLOURS.pet;
        context.beginPath();
        context.arc(x, y, 5, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      } else {
        const edge = atEdge(petSpot);
        const [x, y] = map(edge);
        arrow(context, x, y, edge.angle, 7, COLOURS.pet);
      }

      // You, in the middle, facing up.
      arrow(context, half, half, 0, 6, COLOURS.you);
      context.restore();

      // A thin rim.
      context.strokeStyle = "rgb(255 255 255 / 0.7)";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(half, half, half - 1, 0, Math.PI * 2);
      context.stroke();
    },
  };
}

/** A small arrowhead at (x, y), pointing `angle` radians clockwise from straight up. */
function arrow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  colour: string,
): void {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.fillStyle = colour;
  context.strokeStyle = "rgb(31 41 55 / 0.6)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(0, -size);
  context.lineTo(size * 0.75, size * 0.8);
  context.lineTo(0, size * 0.35);
  context.lineTo(-size * 0.75, size * 0.8);
  context.closePath();
  context.fill();
  context.stroke();
  context.restore();
}
