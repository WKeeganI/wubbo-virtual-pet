import {
  bearing,
  createStarterWorld,
  directionAt,
  distance,
  dot,
  frameAt,
  loopSeconds,
  secondsBetween,
  whereAt,
  normalise,
  sub,
} from "@wubbo/brain";
import { describe, expect, it } from "vitest";
import { CARRIAGES, jumpOffSpot, STATION_NAMES, stationFacing, trainAt } from "./railway.ts";

const world = createStarterWorld();
const railway = world.railway;
if (!railway) throw new Error("no railway");

describe("the railway in 3D", () => {
  it("has a name for every station's board", () => {
    for (const id of railway.stations) expect(STATION_NAMES[id], id).toBeDefined();
  });

  it("turns each station along its track, with the track on the platform's -x side", () => {
    railway.stations.forEach((id, i) => {
      const station = world.objects.find((o) => o.id === id);
      if (!station) throw new Error(id);
      const facing = stationFacing(railway, i, station.position);
      const stop = railway.train.legs[i]?.[0];
      if (!stop) throw new Error("no stop");
      // Along the track (either way round), as directions: a bearing at the platform isn't the
      // same as one on the track, by the pole...
      const track = normalise(sub(railway.train.legs[i]?.[1] ?? stop, stop));
      expect(Math.abs(dot(directionAt(station.position, facing), track)), id).toBeGreaterThan(0.99);
      // ...and the track is to the right (-x is up × forward, turned round: the right).
      const { up } = frameAt(station.position);
      const forward = directionAt(station.position, facing);
      const left = {
        x: up.y * forward.z - up.z * forward.y,
        y: up.z * forward.x - up.x * forward.z,
        z: up.x * forward.y - up.y * forward.x,
      };
      const toTrack = directionAt(station.position, bearing(station.position, stop));
      expect(dot(left, toTrack)).toBeLessThan(0);
    });
  });

  it("lands you beside the track, on the side you're looking, when you jump off", () => {
    // All the way round the loop, the pole included.
    for (let s = 0; s < 380; s += 7) {
      const seat = trainAt(railway, s * 1000).seats[1];
      const left = jumpOffSpot(seat, 0.8);
      const right = jumpOffSpot(seat, -0.8);
      // To the left is north when you're heading east: a quarter turn back.
      const leftwards = directionAt(seat.position, seat.heading - Math.PI / 2);
      expect(dot(sub(left, seat.position), leftwards)).toBeGreaterThan(1.5);
      expect(dot(sub(right, seat.position), leftwards)).toBeLessThan(-1.5);
    }
  });

  it("pulls away and brakes gently without changing the station times", () => {
    const { train } = railway;
    const leaves = train.pauseSeconds * 1000;
    const arrives = leaves + secondsBetween(train, 0, 1) * 1000;
    const position = (t: number) => trainAt(railway, t).engine.position;
    expect(position(leaves - 100)).toEqual(position(leaves - 200));
    expect(distance(position(leaves), position(leaves + 100))).toBeLessThan(0.03);
    expect(distance(position(arrives - 100), position(arrives))).toBeLessThan(0.03);
    expect(distance(position(arrives + 100), whereAt(train, arrives + 100).position)).toBeLessThan(
      0.001,
    );
    expect(distance(position(leaves + 5000), position(leaves + 5100))).toBeGreaterThan(0.39);
  });

  it("keeps the rider facing smoothly round every bend, including the loop seam", () => {
    let maxTurn = 0;
    let maxStep = 0;
    const seat = (frame: number) => trainAt(railway, (frame * 1000) / 60).seats[1];
    let previous = seat(0);
    for (let frame = 1; frame < loopSeconds(railway.train) * 60 + 2; frame++) {
      const next = seat(frame);
      const a = directionAt(previous.position, previous.heading);
      const b = directionAt(next.position, next.heading);
      maxTurn = Math.max(maxTurn, Math.acos(Math.min(1, dot(a, b))));
      maxStep = Math.max(maxStep, distance(previous.position, next.position));
      previous = next;
    }
    expect(maxTurn).toBeLessThan(Math.PI / 180);
    expect(maxStep).toBeLessThan(0.08);
  });

  it("draws the carriages behind the engine, on the track, at the same moment for everyone", () => {
    const now = 123_456_789;
    const { engine, seats } = trainAt(railway, now);
    seats.forEach((carriage, index) => {
      const behind = CARRIAGES[index] ?? 0;
      expect(distance(engine.position, carriage.position)).toBeGreaterThan(behind * 0.8);
      expect(distance(engine.position, carriage.position)).toBeLessThan(behind + 0.01);
    });
    expect(trainAt(railway, now).seats).toEqual(seats);
  });
});
