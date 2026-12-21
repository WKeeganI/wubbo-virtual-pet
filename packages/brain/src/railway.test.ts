import { describe, expect, it } from "vitest";
import { canDo } from "./hear.ts";
import { distanceToObstacle, isWalkable } from "./paths.ts";
import { createPet, NO_TRAVELS, noteBiome, type PetState } from "./pet.ts";
import { directionAt, distance, dot, normalise, sub } from "./planet.ts";
import { RAILWAY_ADDED_IN, railwayCovers, RIDE, rideFrom, ridingYet, trainAt } from "./railway.ts";
import { createRng } from "./rng.ts";
import { loopSeconds, trailAt, trailLength } from "./roaming.ts";
import { hidingSpots, listOptions } from "./scoring.ts";
import { createStarterWorld, STARTER_BIOMES, STARTER_WORLD_VERSION } from "./starter-world.ts";
import { tick } from "./tick.ts";
import { WORDS } from "./words.ts";

const world = createStarterWorld();
const railway = world.railway;
if (!railway) throw new Error("no railway");
const stations = railway.stations.map((id) => {
  const station = world.objects.find((o) => o.id === id);
  if (!station) throw new Error(`no ${id}`);
  return station;
});
const station = (biome: string) => {
  const found = stations.find((s) => STARTER_BIOMES.at(s.position) === biome);
  if (!found) throw new Error(`no station in the ${biome}`);
  return found;
};
const track = railway.train.legs.flat();

describe("the railway round the planet", () => {
  it("has a station in every biome to explore, added in world 20", () => {
    expect(STARTER_WORLD_VERSION).toBeGreaterThanOrEqual(RAILWAY_ADDED_IN);
    const biomes = stations.map((s) => STARTER_BIOMES.at(s.position)).sort();
    expect(biomes).toEqual(["beach", "desert", "forest", "snow", "town"]);
    expect(stations.every((s) => s.addedIn === RAILWAY_ADDED_IN)).toBe(true);
  });

  it("is a loop of track several hundred metres round", () => {
    expect(trailLength(railway.train)).toBeGreaterThan(500);
    expect(trailLength(railway.train)).toBeLessThan(900);
  });

  /** Whatever's nearer the middle of the track than `room` metres (gathered, then checked once). */
  const nearTheTrack = (shape: "box" | "circle", room: number) =>
    world.obstacles
      .filter((o) => o.shape === shape && track.some((p) => distanceToObstacle(o, p) < room))
      .map((o) => o.kind);

  it("keeps out of the lakes and away from every building", () => {
    expect(track.filter((p) => STARTER_BIOMES.at(p) === "lake")).toEqual([]);
    expect(nearTheTrack("box", 2)).toEqual([]);
  });

  it("has nothing standing on the line or a platform, nor a tree's branches over it", () => {
    expect(nearTheTrack("circle", 1)).toEqual([]);
    const onRailway = railwayCovers(world);
    const inTheWay = world.obstacles.filter(
      (o) =>
        o.shape === "circle" && onRailway(o.at, o.kind === "tree" ? o.height * 0.32 : o.radius),
    );
    expect(inTheWay.map((o) => o.kind)).toEqual([]);
  });

  it("leaves the lakes be, though a station's on a beach: still no walking on water", () => {
    expect(world.obstacles.filter((o) => o.kind === "lake")).toHaveLength(2);
    for (const { at } of world.waters) expect(isWalkable(world, at)).toBe(false);
  });

  it("isn't somewhere to hide in the long grass", () => {
    const onRailway = railwayCovers(world);
    expect(hidingSpots(world).length).toBeGreaterThan(100);
    expect(hidingSpots(world).filter((p) => onRailway(p, 0.6))).toEqual([]);
  });

  it("covers its track and platforms, and nothing in a world without one", () => {
    const onRailway = railwayCovers(world);
    expect(track.every((p) => onRailway(p))).toBe(true);
    expect(stations.every((s) => onRailway(s.position))).toBe(true);
    const without = railwayCovers({ objects: world.objects });
    expect(track.some((p) => without(p))).toBe(false);
  });

  it("has its platforms beside the track, where the pet can stand", () => {
    for (const s of stations) {
      expect(isWalkable(world, s.position), s.id).toBe(true);
      const nearest = Math.min(...track.map((p) => distance(p, s.position)));
      expect(nearest).toBeLessThan(3);
      expect(nearest).toBeGreaterThan(1.5);
    }
  });

  it("runs a train round on a timetable: the same place at the same time, for everyone", () => {
    const loop = loopSeconds(railway.train);
    const once = trainAt(railway, 1_000_000).position;
    const again = trainAt(railway, 1_000_000 + loop * 1000 * 3).position;
    expect(distance(once, again)).toBeLessThan(1e-6);
  });

  it("faces the way it's going all the way round, even by the pole, where bearings swing", () => {
    for (let s = 0; s < trailLength(railway.train); s += 1.3) {
      const { position, heading } = trailAt(railway.train, s);
      const ahead = trailAt(railway.train, s + 0.2).position;
      const going = normalise(sub(ahead, position));
      // 1 is exactly the same way; bends turn it a hair.
      expect(dot(directionAt(position, heading), going), `${s.toFixed(0)} m`).toBeGreaterThan(0.99);
    }
  });

  it("means the same as the visitors' words for it, so the train station wish comes true", () => {
    for (const id of ["a-train-station", "a-train", "take-a-train-ride"]) {
      const word = WORDS.find((w) => w.id === id);
      expect(word && canDo(word, world), id).toBe(true);
    }
  });
});

describe("riding the train", () => {
  /** A pet on the town station's platform that's been everywhere but the desert lately. */
  function longingForTheDesert(): PetState {
    let travels = NO_TRAVELS;
    for (const biome of ["snow", "beach", "forest", "town"] as const) {
      travels = noteBiome(travels, biome, 40 * 3_600_000);
    }
    travels = noteBiome(travels, "desert", 0);
    travels = noteBiome(travels, "town", 41 * 3_600_000);
    return { ...createPet({ name: "Testy", position: station("town").position }), travels };
  }
  const NOW = 42 * 3_600_000;

  it("takes it to the biome it's longing to explore", () => {
    const ride = listOptions(longingForTheDesert(), world, createRng(1), NOW).find(
      (o) => o.action.id === RIDE.id,
    );
    expect(ride?.action.label).toBe("riding the train to the desert");
    expect(ride?.action.ride?.to).toBe(station("desert").id);
  });

  it("waits for the train, rides, and gets off at the other end", () => {
    const pet = longingForTheDesert();
    const ride = listOptions(pet, world, createRng(1), NOW).find((o) => o.action.id === RIDE.id);
    if (!ride) throw new Error("no ride");
    const times = rideFrom(railway, station("town").id, station("desert").id, NOW);
    if (!times) throw new Error("no ride");
    expect(times.wait).toBeLessThanOrEqual(loopSeconds(railway.train));
    expect(times.ride).toBeGreaterThan(30);
    // On the platform, set on riding: a minute at a time until it's off the train.
    let state: PetState = { ...pet, activity: { kind: "moving", commitment: ride } };
    let nowMs = NOW;
    const rng = createRng(3);
    let finished = false;
    for (let minute = 0; minute < 30 && !finished; minute++) {
      const result = tick(state, { world, dtSeconds: 60, nowMs, rng });
      finished = result.events.some((e) => e.type === "finished" && e.actionId === RIDE.id);
      state = result.state;
      nowMs += 60_000;
    }
    expect(finished).toBe(true);
    // Off at the desert station's platform (and then off to whatever's next from there).
    expect(STARTER_BIOMES.at(state.position)).toBe("desert");
    expect(distance(state.position, station("desert").position)).toBeLessThan(60);
  });

  it("is on the platform while it waits, and on the train once it's left", () => {
    const from = station("town").id;
    const to = station("desert").id;
    const times = rideFrom(railway, from, to, NOW);
    if (!times) throw new Error("no ride");
    const duration = times.wait + times.ride;
    expect(ridingYet(railway, from, to, duration, 0)).toBe(times.wait <= 0);
    expect(ridingYet(railway, from, to, duration, times.wait + 1)).toBe(true);
  });

  it("isn't offered where it is already: no ride from the town to the town", () => {
    const pet = { ...longingForTheDesert(), travels: NO_TRAVELS };
    const rides = listOptions(pet, world, createRng(1), NOW).filter((o) => o.action.id === RIDE.id);
    for (const ride of rides) expect(ride.action.ride?.to).not.toBe(ride.objectId);
  });
});
