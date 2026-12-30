import { bearing, between, distance, distanceToArc, travel, type Point } from "./planet.ts";
import { distanceToObstacle } from "./paths.ts";
import { railwayCovers } from "./railway.ts";
import { HALF_PATH, streetCovers, streetSamples } from "./streets.ts";
import type { Obstacle, Street, World } from "./world.ts";

const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** Join the doormats and station to the green, sharing stretches already laid. */
export function layOutTown(world: World) {
  const streets: Street[] = [];
  const town = world.biomes;
  if (!town) return { streets, obstacles: world.obstacles };
  const home = town.home;
  const destinations = world.objects.filter((o) => o.name === "cottage" || o.id === "station-town");
  const stops = destinations
    .map((o) => o.position)
    .sort((a, b) => squared(a, home) - squared(b, home));

  const nearby = world.obstacles.filter((o) => distance(o.at, home) < town.townRadius + 5);
  const wild = world.objects.filter(
    (o) => !o.roams && !destinations.includes(o) && distance(o.position, home) < town.townRadius,
  );
  const meadows = world.meadows.filter((m) => distance(m.at, home) < town.townRadius);
  const railway = railwayCovers(world);
  const centre: Point[] = [home];
  const verges: Point[] = [];
  const blocked = (p: Point, room: number) =>
    nearby.some((o) => distanceToObstacle(o, p) < room) ||
    wild.some((o) => squared(p, o.position) < (room + 0.75) ** 2);

  function clear(from: Point, to: Point) {
    if (meadows.some((m) => distanceToArc(m.at, from, to) < 2.6)) return false;
    const steps = Math.ceil(distance(from, to) / 0.6);
    for (let i = 1; i < steps; i++) {
      if (blocked(between(from, to, i / steps), HALF_PATH)) return false;
    }
    return true;
  }
  function pave(from: Point, to: Point) {
    const street = { from, to };
    streets.push(street);
    const samples = streetSamples(street);
    centre.push(...samples);
    samples.forEach((p, i) => {
      if ((i + 1) % 4 !== 0 || i + 1 === samples.length) return;
      for (const side of [-1, 1])
        verges.push(travel(p, bearing(p, to) + (side * Math.PI) / 2, HALF_PATH + 0.62));
    });
  }
  for (const stop of stops) {
    // Join the nearest clear stretch. When the green itself has no straight way through,
    // try a dogleg on either side to keep the pet's hiding places grassy.
    const choices = centre
      .filter((_, i) => i % 4 === 0)
      .sort((a, b) => squared(a, stop) - squared(b, stop));
    const start = choices.find((from) => clear(from, stop));
    if (start) {
      pave(start, stop);
      continue;
    }
    const middle = between(home, stop, 0.5);
    const bend = [4, -4, 7, -7]
      .map((d) => travel(middle, bearing(middle, stop) + Math.PI / 2, d))
      .find((p) => clear(home, p) && clear(p, stop));
    if (bend) pave(home, bend);
    pave(bend ?? home, stop);
  }
  const onPath = streetCovers({ biomes: town, streets });
  // The animals already have fixed walks. Leave room for them and for the pet
  // to stand beside them at a stop, including the navigation grid's margin.
  const trails = world.objects.flatMap((o) => (o.roams ? [o.roams.legs.flat()] : []));
  const lamps: Obstacle[] = [];
  for (const at of verges) {
    if (onPath(at, 0.48) || lamps.some((l) => squared(l.at, at) < 7 ** 2)) continue;
    if (stops.some((s) => squared(s, at) < 2.7 ** 2) || blocked(at, 1.3) || railway(at, 1.1))
      continue;
    if (
      trails.some((points) =>
        points.some((p, i) => distanceToArc(at, p, points[(i + 1) % points.length] ?? p) < 1.65),
      )
    )
      continue;
    lamps.push({ shape: "circle", kind: "streetlamp", at, radius: 0.2, height: 3.1 });
  }

  return { streets, obstacles: [...world.obstacles, ...lamps] };
}
