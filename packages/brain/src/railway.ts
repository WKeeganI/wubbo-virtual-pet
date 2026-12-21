import { BIOME_NAMES, type Biome, type BiomeMap } from "./biomes.ts";
import { bearing, bearingAlong, distance, travel, type Point } from "./planet.ts";
import { isWalkable } from "./paths.ts";
import { secondsBetween, untilLeaving, whereAt, type Whereabouts } from "./roaming.ts";
import type { ActionDef, Obstacle, Railway, Roaming, World, WorldObject } from "./world.ts";

/*
 * The railway round the planet (world 20): a loop of track through every biome, with a
 * station in each (the town, the north pole, the desert, by the castle in the deep forest, and
 * on the big lake's beach), and one train going round and round on a timetable: where it is
 * comes from the clock alone (it's a `Roaming`, like an animal's), so every visitor sees it in
 * the same place. Wubbo rides it to where he's longing to explore; visitors can ride it too.
 */

/** The railway came with world 20. */
export const RAILWAY_ADDED_IN = 20;
/** The train's speed between stations, metres a second. */
const TRAIN_SPEED = 4;
/** How long it stands at each station, seconds. */
const STANDS = 40;
/** How far the platform is from the middle of the track, metres. */
const PLATFORM_SIDE = 2.4;
/** Room kept clear either side of the middle of the track, metres: the train, and a bit. */
const TRACK_ROOM = 1.1;
/** Half a platform's length, and the room kept clear round its middle line, metres. */
const PLATFORM_HALF = 3.5;
const PLATFORM_ROOM = 1.5;
/** About how far apart the track's points are, metres. */
const TRACK_STEP = 2;

/** Riding the train: the station's one action. Where to, and how long, is worked out at the time. */
export const RIDE: ActionDef = {
  id: "ride-the-train",
  label: "riding the train",
  // An estimate: the real ride is timed from the timetable (`rideFrom`).
  durationSeconds: 4 * 60,
  // Sitting by the window, watching the planet go by.
  effects: { fun: 18, energy: 2 },
  tags: ["explore", "rest"],
};

/** What the railway's laid out from: where its stations go. */
export interface RailwaySpots {
  /** The middle of town. */
  readonly home: Point;
  /** The castle's door, deep in the forest. */
  readonly castle: Point;
  readonly radius: number;
}

/** The station in each biome, in the order the train calls at them, and roughly where. */
function stationSpots(spots: RailwaySpots, biomes: BiomeMap): readonly (readonly [Biome, Point])[] {
  const { home, castle, radius } = spots;
  const north: Point = { x: 0, y: radius, z: 0 };
  const lake = biomes.lakes[1] ?? biomes.lake;
  return [
    // On the north-east side of town, where the line can leave between the cottages.
    ["town", travel(home, (50 * Math.PI) / 180, 18)],
    ["snow", travel(north, bearing(north, home), 8)],
    ["desert", biomes.desert],
    ["forest", travel(castle, bearing(castle, home) + 1.2, 9)],
    // On the big lake's beach.
    ["beach", travel(lake.at, bearing(lake.at, home) + 0.9, lake.radius + 4)],
  ];
}

/** Where the railway is on the ground: the middle of its track, and of each platform. */
interface Footprint {
  readonly track: readonly Point[];
  readonly platforms: readonly Point[];
}

/** The middle line of the platform at `platform`, by the track from `stop` to `ahead`. */
function platformLine(platform: Point, stop: Point, ahead: Point): Point[] {
  const along = bearingAlong(platform, stop, ahead);
  return [-1, -0.5, 0, 0.5, 1].map((f) => travel(platform, along, f * PLATFORM_HALF));
}

/** Whether something at `p`, reaching `spread` metres out, is on the track or a platform. */
function inTheWay({ track, platforms }: Footprint, p: Point, spread: number): boolean {
  // Straight-line distances, compared squared: this is asked of every tuft of grass.
  const nearer = (points: readonly Point[], room: number) =>
    points.some((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2 < room ** 2);
  return nearer(track, TRACK_ROOM + spread) || nearer(platforms, PLATFORM_ROOM + spread);
}

/**
 * How far something growing or lying about reaches out from its middle, low enough to brush
 * the train, metres: a tree's branches go well beyond its trunk (as scenery.ts draws them); a
 * palm's leaves are high over the line.
 */
function spreadOf(o: Extract<Obstacle, { shape: "circle" }>): number {
  switch (o.kind) {
    case "tree":
    case "snowpine":
    case "cactus":
      return o.height * 0.34;
    default:
      return o.radius * 1.2;
  }
}

/**
 * Tells what's on `world`'s railway (within `spread` metres of its track or a platform):
 * nothing should grow there. Always false for a world without one.
 */
export function railwayCovers(
  world: Partial<Pick<World, "railway" | "objects">>,
): (p: Point, spread?: number) => boolean {
  const { railway, objects = [] } = world;
  if (!railway) return () => false;
  const { legs } = railway.train;
  const platforms = railway.stations.flatMap((id, i) => {
    const [stop, ahead] = legs[i] ?? [];
    const station = objects.find((o) => o.id === id);
    return station && stop && ahead ? platformLine(station.position, stop, ahead) : [];
  });
  const footprint = { track: legs.flat(), platforms };
  return (p, spread = 0) => inTheWay(footprint, p, spread);
}

/** A point scaled out to the planet's surface. */
function onSurface(p: Point, radius: number): Point {
  const length = Math.hypot(p.x, p.y, p.z);
  return { x: (p.x / length) * radius, y: (p.y / length) * radius, z: (p.z / length) * radius };
}

/**
 * A smooth loop through `stops` (a Catmull-Rom curve, drawn in 3D and laid back on the
 * planet), as legs from each stop to the next, a point every `TRACK_STEP` metres or so.
 */
function smoothLoop(stops: readonly Point[], radius: number): Point[][] {
  const n = stops.length;
  const at = (i: number) => stops[((i % n) + n) % n] ?? { x: 0, y: radius, z: 0 };
  return stops.map((_, i) => {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.ceil(distance(p1, p2) / TRACK_STEP));
    const leg: Point[] = [];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const curve = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      leg.push(
        onSurface(
          {
            x: curve(p0.x, p1.x, p2.x, p3.x),
            y: curve(p0.y, p1.y, p2.y, p3.y),
            z: curve(p0.z, p1.z, p2.z, p3.z),
          },
          radius,
        ),
      );
    }
    return leg;
  });
}

/**
 * The railway laid out on `world` (everything else already placed): its track, its stations
 * (beside the track, on whichever side the platform has room) and the world with the trees,
 * rocks and bushes on the line cleared, and anything else standing on it moved out of the way
 * (cleared, as the castle's grounds were).
 */
export function layOutRailway(
  world: World,
  biomes: BiomeMap,
  spots: RailwaySpots,
): { readonly railway: Railway; readonly objects: WorldObject[]; readonly obstacles: Obstacle[] } {
  const where = stationSpots(spots, biomes);
  const legs = smoothLoop(
    where.map(([, p]) => p),
    spots.radius,
  );
  const track = legs.flat();
  const clearOf = (footprint: Footprint) =>
    world.obstacles.filter(
      (o) => o.shape !== "circle" || o.kind === "lake" || !inTheWay(footprint, o.at, spreadOf(o)),
    );
  // The line first, so the platforms can go where there's room; then the platforms too.
  const cleared: World = { ...world, obstacles: clearOf({ track, platforms: [] }) };
  const platforms: Point[] = [];
  const stations: WorldObject[] = where.map(([biome], i) => {
    const stop = legs[i]?.[0] ?? where[i]?.[1] ?? spots.home;
    const ahead = legs[i]?.[1] ?? stop;
    const along = bearing(stop, ahead);
    const sides = [along + Math.PI / 2, along - Math.PI / 2].map((b) =>
      travel(stop, b, PLATFORM_SIDE),
    );
    const platform = sides.find((p) => isWalkable(cleared, p)) ?? sides[0] ?? stop;
    platforms.push(...platformLine(platform, stop, ahead));
    return {
      id: `station-${biome}`,
      name: "railway station",
      position: platform,
      actions: [RIDE],
      addedIn: RAILWAY_ADDED_IN,
    };
  });
  const train: Roaming = { legs, speed: TRAIN_SPEED, pauseSeconds: STANDS };
  return {
    railway: { train, stations: stations.map((s) => s.id) },
    // Nothing the pet uses stands on the line (an animal's loop just crosses it).
    objects: [
      ...world.objects.filter(
        (o) => o.roams !== undefined || !inTheWay({ track, platforms }, o.position, 1.4),
      ),
      ...stations,
    ],
    obstacles: clearOf({ track, platforms }),
  };
}

/** Where the train is at `nowMs`, by the timetable. */
export function trainAt(railway: Railway, nowMs: number): Whereabouts {
  return whereAt(railway.train, nowMs);
}

/**
 * A ride from one station to another, if the train goes there: how long until it leaves (the
 * wait on the platform) and how long it takes to get there, seconds.
 */
export function rideFrom(
  railway: Railway,
  from: string,
  to: string,
  nowMs: number,
): { readonly wait: number; readonly ride: number } | null {
  const a = railway.stations.indexOf(from);
  const b = railway.stations.indexOf(to);
  if (a < 0 || b < 0 || a === b) return null;
  return { wait: untilLeaving(railway.train, a, nowMs), ride: secondsBetween(railway.train, a, b) };
}

/**
 * Riding the train from `station`, if the pet's longing to be somewhere it goes: to the
 * station in the biome it's exploring towards (`exploringTowards`), timed by the timetable
 * from now (re-timed when it gets to the platform: `timedRide`). Null if there's no station
 * there, or it's in that biome already.
 */
export function rideTo(
  action: ActionDef,
  station: WorldObject,
  world: World,
  towards: Biome | null,
  biomeAt: (p: Point) => Biome,
  nowMs: number,
): ActionDef | null {
  const { railway } = world;
  if (!railway || towards === null || biomeAt(station.position) === towards) return null;
  const to = world.objects.find(
    (o) =>
      o.id !== station.id && railway.stations.includes(o.id) && biomeAt(o.position) === towards,
  );
  const times = to ? rideFrom(railway, station.id, to.id, nowMs) : null;
  if (!to || !times) return null;
  return {
    ...action,
    label: `riding the train to ${BIOME_NAMES[towards]}`,
    durationSeconds: times.wait + times.ride,
    ride: { to: to.id, at: to.position },
  };
}

/**
 * A ride timed from when the pet gets to the platform (`nowMs`): how long it waits for the
 * train, and the ride. Anything else is as it is.
 */
export function timedRide(
  action: ActionDef,
  station: string | null,
  world: World,
  nowMs: number,
): ActionDef {
  if (!action.ride || !world.railway || station === null) return action;
  const times = rideFrom(world.railway, station, action.ride.to, nowMs);
  return times ? { ...action, durationSeconds: times.wait + times.ride } : action;
}

/**
 * How far into a ride (`elapsed` seconds of an action of `duration`) the pet is still waiting
 * on the platform, and when it's on the train: for drawing it. The ride's length is fixed by
 * the timetable, so the wait is what's left.
 */
export function ridingYet(
  railway: Railway,
  from: string,
  to: string,
  duration: number,
  elapsed: number,
): boolean {
  const a = railway.stations.indexOf(from);
  const b = railway.stations.indexOf(to);
  if (a < 0 || b < 0) return false;
  return elapsed >= duration - secondsBetween(railway.train, a, b);
}
