import {
  bearing,
  bearingAlong,
  distance,
  stopsAlong,
  trailAt,
  trailLength,
  travel,
  whereAt,
  type Point,
  type Railway,
  type Whereabouts,
  type World,
  type WorldObject,
} from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { createNearbyBatch, type BatchItem, type NearbyBatch } from "./nearby-batch.ts";
import { mergedMesh, type Part } from "./paint.ts";
import { groundMatrix, standOn, toVector } from "./planet-frame.ts";

/*
 * The railway in 3D: its track (sleepers and rails, drawn in two batches, only near you), a
 * platform with a shelter and a name board at each station, and the train, a little red
 * engine pulling two open carriages, wherever the timetable has it (`whereAt`, the same for
 * everyone). Wubbo rides in the first carriage; you can ride in the second.
 */

/** The names on the stations' boards, by station id. */
export const STATION_NAMES: Readonly<Record<string, string>> = {
  "station-town": "Town",
  "station-snow": "North Pole",
  "station-desert": "Desert",
  "station-forest": "Castle",
  "station-beach": "Big Lake",
};

/** How far apart the track's sleepers are, metres. */
const SLEEPER_GAP = 0.7;
/** Half the distance between the rails, metres. */
const HALF_GAUGE = 0.5;
/** Track further off than this isn't drawn, metres. */
const TRACK_DISTANCE = 90;
/** How far behind the engine each carriage is, metres along the track. */
export const CARRIAGES = [3.1, 6] as const;
/** How high the carriages' floors are: where a passenger sits, metres. */
export const SEAT_HEIGHT = 0.45;

const box = (w: number, h: number, l: number) => new THREE.BoxGeometry(w, h, l);
/** Wheels either side, at each of `at` (along the vehicle). */
const wheels = (at: readonly number[], radius: number): Part[] =>
  [-1, 1].flatMap((side) =>
    at.map((z) => ({
      geometry: new THREE.CylinderGeometry(radius, radius, 0.12, 12)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.66, radius, z),
      colour: "#2b2f36",
    })),
  );

/** The engine: a red steam engine with a black chimney and a lamp. Its front is +z. */
function engine(): THREE.Mesh {
  return mergedMesh([
    { geometry: box(1.4, 0.2, 2.8).translate(0, 0.42, 0), colour: "#3a3f47" },
    {
      geometry: new THREE.CylinderGeometry(0.5, 0.5, 1.6, 16)
        .rotateX(Math.PI / 2)
        .translate(0, 0.95, 0.45),
      colour: "#d23c3c",
    },
    { geometry: box(1.4, 1.2, 1.0).translate(0, 1.1, -0.8), colour: "#d23c3c" },
    { geometry: box(1.6, 0.1, 1.2).translate(0, 1.75, -0.8), colour: "#1f2329" },
    {
      geometry: new THREE.CylinderGeometry(0.13, 0.17, 0.6, 10).translate(0, 1.65, 0.95),
      colour: "#1f2329",
    },
    { geometry: new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.95, 1.28), colour: "#ffd166" },
    { geometry: box(0.5, 0.35, 0.05).translate(0, 1.2, -0.27), colour: "#bfe3ff" },
    ...wheels([-0.9, 0, 0.9], 0.3),
  ]);
}

/** A carriage: open on top, green, with a wooden floor, so whoever's riding can be seen. */
function carriage(): THREE.Mesh {
  const green = "#3f8f5a";
  return mergedMesh([
    { geometry: box(1.5, 0.15, 2.5).translate(0, SEAT_HEIGHT - 0.08, 0), colour: "#8b6a4e" },
    ...[-1, 1].map((side) => ({
      geometry: box(0.08, 0.55, 2.5).translate(side * 0.71, SEAT_HEIGHT + 0.27, 0),
      colour: green,
    })),
    ...[-1, 1].map((end) => ({
      geometry: box(1.5, 0.55, 0.08).translate(0, SEAT_HEIGHT + 0.27, end * 1.21),
      colour: green,
    })),
    // A cream rim round the top of the sides: no lid, it's open.
    ...[-1, 1].flatMap((side) => [
      {
        geometry: box(0.14, 0.06, 2.56).translate(side * 0.71, SEAT_HEIGHT + 0.57, 0),
        colour: "#f2e8cf",
      },
      {
        geometry: box(1.5, 0.06, 0.14).translate(0, SEAT_HEIGHT + 0.57, side * 1.21),
        colour: "#f2e8cf",
      },
    ]),
    ...wheels([-0.8, 0.8], 0.26),
  ]);
}

/**
 * A station: a stone platform along the track (its front, +z, the way the train goes), a
 * shelter at the back (+x, away from the track) and a name board facing the track.
 */
export function createStation(name: string): THREE.Group {
  const group = new THREE.Group();
  const stone = "#c9c2b5";
  const wood = "#8b5e3c";
  const shelter = mergedMesh([
    { geometry: box(2.4, 0.3, 7).translate(0, 0.15, 0), colour: stone },
    { geometry: box(2.4, 0.04, 7).translate(0, 0.31, 0), colour: "#b5ad9f" },
    // The platform's edge, painted, nearest the track.
    { geometry: box(0.15, 0.02, 7).translate(-1.12, 0.33, 0), colour: "#f2c14e" },
    ...[-1.4, 1.4].map((z) => ({
      geometry: box(0.12, 2.1, 0.12).translate(0.95, 1.35, z),
      colour: wood,
    })),
    { geometry: box(1.3, 0.12, 3.4).rotateZ(-0.12).translate(0.55, 2.45, 0), colour: "#a63d40" },
    { geometry: box(0.9, 0.12, 2.2).translate(0.75, 0.75, 0), colour: wood },
    ...[-0.9, 0.9].map((z) => ({
      geometry: box(0.1, 0.45, 0.1).translate(0.75, 0.52, z),
      colour: wood,
    })),
    ...[-2.8, 2.8].map((z) => ({
      geometry: box(0.08, 1.9, 0.08).translate(-0.6, 1.25, z),
      colour: wood,
    })),
  ]);
  shelter.name = "station";
  group.add(shelter);
  // The name boards, at either end, facing the track (-x), readable from the train.
  const board = nameBoard(name);
  if (board) {
    for (const z of [-2.8, 2.8]) {
      const copy = board.clone();
      copy.position.set(-0.62, 2.25, z);
      group.add(copy);
    }
  }
  return group;
}

/** A white board with the station's name in dark letters (none where there's no canvas). */
function nameBoard(name: string): THREE.Mesh | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#fdfaf2";
  context.fillRect(0, 0, 256, 64);
  context.strokeStyle = "#2b3a55";
  context.lineWidth = 6;
  context.strokeRect(3, 3, 250, 58);
  context.fillStyle = "#2b3a55";
  context.font = "bold 34px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name, 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.35),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8, side: THREE.DoubleSide }),
  );
  // Facing the track (-x), so it reads from the train.
  board.rotation.y = -Math.PI / 2;
  return board;
}

/**
 * Which way to turn a station so its platform runs along the track and the track is on its
 * -x side (the shelter behind, at +x): the track's bearing there, or that turned round.
 */
export function stationFacing(railway: Railway, index: number, platform: Point): number {
  const leg = railway.train.legs[index] ?? [];
  const stop = leg[0] ?? platform;
  // The way the track goes, as a bearing at the platform.
  const along = bearingAlong(platform, stop, leg[1] ?? stop);
  // +x is to the left of the way it faces: the track should be on the right.
  const toTrack = bearing(platform, stop);
  const left = along - Math.PI / 2;
  const onLeft = Math.cos(toTrack - left) > 0;
  return onLeft ? along + Math.PI : along;
}

/**
 * Ease out of each station and brake into the next. Integrate a short, linear speed ramp
 * at either end and scale cruising speed to keep the timetable's exact arrival times.
 */
function engineAlong({ train }: Railway, engine: Whereabouts): number {
  if (!engine.moving) return engine.along;
  const stops = stopsAlong(train);
  const start = stops[engine.stop] ?? 0;
  const end = stops[engine.stop + 1] ?? trailLength(train);
  const length = end - start;
  const ramp = Math.min(1.5 * train.speed, length / 2);
  if (ramp <= 0 || engine.along < start) return engine.along;
  const distance = engine.along - start;
  const fromEnd = Math.min(distance, length - distance);
  const eased = fromEnd < ramp ? (fromEnd * fromEnd) / (2 * ramp) : fromEnd - ramp / 2;
  const metres = (eased * length) / (length - ramp);
  return distance < length / 2 ? start + metres : end - metres;
}

function vehicleAlong(railway: Railway, along: number) {
  const { position } = trailAt(railway.train, along);
  // Face along the vehicle's wheelbase. A single track segment turns abruptly at its end,
  // which used to kick the rider's camera sideways every couple of metres.
  const rear = trailAt(railway.train, along - 1.2).position;
  const front = trailAt(railway.train, along + 1.2).position;
  return { position, heading: bearingAlong(position, rear, front) };
}

/** One reading of the timetable for the meshes, riders, map and boarding button. */
export function trainAt(railway: Railway, nowMs: number) {
  const where = whereAt(railway.train, nowMs);
  const along = engineAlong(railway, where);
  return {
    stop: where.moving ? null : where.stop,
    engine: vehicleAlong(railway, along),
    seats: [
      vehicleAlong(railway, along - CARRIAGES[0]),
      vehicleAlong(railway, along - CARRIAGES[1]),
    ] as const,
  };
}

/** How far to the side of the track you land, jumping off between stations, metres. */
const JUMP_ASIDE = 1.9;

/**
 * Where you land jumping off a moving train: beside the track, on the side you're looking
 * towards. `turnedLeft` is how far your view is turned left of the way the carriage faces,
 * radians (negative: right).
 */
export function jumpOffSpot(
  seat: { readonly position: Point; readonly heading: number },
  turnedLeft: number,
): Point {
  // Bearings go clockwise, so the left is a quarter turn back.
  const side = Math.sin(turnedLeft) > 0 ? -Math.PI / 2 : Math.PI / 2;
  return travel(seat.position, seat.heading + side, JUMP_ASIDE);
}

export interface RailwayScene {
  readonly group: THREE.Group;
  /** Draws only the track near `eye`. */
  refresh(eye: Point): void;
  /** Moves the train to where the timetable has it at `nowMs`. */
  update(nowMs: number): void;
  /** Positions as drawn this frame. Wubbo rides in seat 0, the visitor in seat 1. */
  readonly pose: ReturnType<typeof trainAt>;
  readonly station: WorldObject | null;
}

/** The railway's track and train, for `world` (nothing, if it has no railway). */
export function createRailwayScene(world: World): RailwayScene | null {
  const { railway } = world;
  if (!railway) return null;
  const group = new THREE.Group();
  const { train } = railway;
  const length = trailLength(train);

  // Sleepers every `SLEEPER_GAP` metres, and the rails in short straight pieces.
  const local = new THREE.Matrix4();
  const sleepers: BatchItem[] = [];
  for (let s = 0; s < length; s += SLEEPER_GAP) {
    const { position, heading } = trailAt(train, s);
    sleepers.push({
      at: position,
      matrix: groundMatrix(position, heading, 0.04).multiply(local.makeScale(1.6, 0.08, 0.24)),
      colour: null,
      height: 0.1,
      reach: 0.8,
    });
  }
  const rails: BatchItem[] = [];
  const points = train.legs.flat();
  points.forEach((p, i) => {
    const next = points[(i + 1) % points.length] ?? p;
    const metres = distance(p, next);
    const middle = travel(p, bearing(p, next), metres / 2);
    for (const side of [-1, 1]) {
      const at = travel(middle, bearingAlong(middle, p, next) + Math.PI / 2, side * HALF_GAUGE);
      const heading = bearingAlong(at, p, next);
      rails.push({
        at,
        matrix: groundMatrix(at, heading, 0.12).multiply(
          local.makeScale(0.07, 0.08, metres + 0.05),
        ),
        colour: null,
        height: 0.15,
        reach: metres / 2,
      });
    }
  });
  const track = { maxDistance: TRACK_DISTANCE, castShadow: false };
  const batches: NearbyBatch[] = [
    createNearbyBatch(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: "#6b4f3a", roughness: 0.9 }),
      sleepers,
      track,
    ),
    createNearbyBatch(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: "#8a929c", roughness: 0.35, metalness: 0.6 }),
      rails,
      track,
    ),
  ];
  for (const batch of batches) group.add(batch.mesh);

  // The train: the engine in front, then the carriages.
  const vehicles = [engine(), carriage(), carriage()];
  for (const vehicle of vehicles) {
    vehicle.castShadow = true;
    group.add(vehicle);
  }
  const stations = railway.stations.map((id) => world.objects.find((o) => o.id === id));
  let pose = trainAt(railway, 0);

  return {
    group,
    refresh(eye) {
      for (const batch of batches) batch.refresh(eye);
    },
    update(nowMs) {
      pose = trainAt(railway, nowMs);
      const positions = [pose.engine, ...pose.seats];
      vehicles.forEach((vehicle, i) => {
        const spot = positions[i];
        if (!spot) return;
        toVector(spot.position, vehicle.position);
        standOn(spot.position, spot.heading, vehicle.quaternion);
      });
    },
    get pose() {
      return pose;
    },
    get station() {
      return pose.stop === null ? null : (stations[pose.stop] ?? null);
    },
  };
}
