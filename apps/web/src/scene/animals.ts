import { alongTo, type Roaming } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { mergedMesh, type Part } from "./paint.ts";

/*
 * The animals roaming the planet's biomes: a cat, rabbits, deer, crabs, lizards, penguins and
 * a fox. Each is a few simple shapes merged into one mesh (one draw), its front +z. A group
 * of them is drawn where the brain says they are (`whereAt`, garden-scene.ts), and `herdPose`
 * places each animal in the group: following its leader along the trail, grazing or basking
 * at a stop, and gathering round the pet when it comes to see them.
 */

type Kind = "cat" | "rabbits" | "deer" | "crabs" | "lizards" | "penguins" | "fox";

/** How the group is getting on: walking its trail, stopped at a stop, or with the pet. */
export type HerdMode = "walking" | "stopped" | "meeting";

/** Where one animal is in its group, in the group's own frame (front +z, up +y). */
export interface AnimalPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Turned this far from the group's front, radians (anticlockwise seen from above). */
  readonly turn: number;
  /** Tipped forwards (grazing, nibbling), radians. */
  readonly pitch: number;
  /** Rocked side to side (waddling), radians. */
  readonly roll: number;
}

/** What each kind looks like in a group, and how it moves. */
interface KindStyle {
  /** How many are drawn in a group. */
  readonly count: number;
  /** How far apart they keep, metres. */
  readonly spread: number;
  /**
   * How far it sticks out in front when it faces the pet, metres: its nose (a crab, which
   * sits sideways, its claw). It keeps that much clear of the pet, and `PET_ROOM` more.
   */
  readonly reach: number;
  readonly build: (index: number) => THREE.Mesh;
}

/** Room kept clear round the pet's middle when animals gather round it: its body, squashed. */
export const PET_ROOM = 0.72;

const sphere = (r: number, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
const cone = (r: number, h: number, sides = 6) => new THREE.ConeGeometry(r, h, sides);
const stick = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 5);
/** Two of a part, mirrored either side (x and -x). */
const pair = (make: (side: number) => Part): Part[] => [make(-1), make(1)];
const eyes = (x: number, y: number, z: number, size = 0.014): Part[] =>
  pair((side) => ({ geometry: sphere(size, 6, 4).translate(side * x, y, z), colour: "#1f2933" }));

function cat(): THREE.Mesh {
  const fur = "#e39b52";
  return mergedMesh([
    { geometry: sphere(0.16).scale(0.85, 0.8, 1.6).translate(0, 0.22, 0), colour: fur },
    { geometry: sphere(0.1).scale(0.8, 0.9, 0.8).translate(0, 0.2, 0.14), colour: "#fbefe1" },
    { geometry: sphere(0.12).translate(0, 0.36, 0.26), colour: fur },
    ...pair((side) => ({
      geometry: cone(0.045, 0.08, 4).translate(side * 0.07, 0.48, 0.25),
      colour: fur,
    })),
    ...eyes(0.045, 0.39, 0.36, 0.016),
    { geometry: sphere(0.02, 6, 4).translate(0, 0.35, 0.38), colour: "#e8838f" },
    ...[-1, 1].flatMap((side) =>
      [-1, 1].map((end) => ({
        geometry: stick(0.03, 0.16).translate(side * 0.08, 0.08, end * 0.15),
        colour: fur,
      })),
    ),
    // Its tail curling up behind.
    { geometry: stick(0.022, 0.3).rotateX(-0.5).translate(0, 0.34, -0.33), colour: "#c97c3a" },
  ]);
}

function rabbit(): THREE.Mesh {
  const fur = "#b9a58d";
  return mergedMesh([
    { geometry: sphere(0.12).scale(1, 0.9, 1.3).translate(0, 0.12, 0), colour: fur },
    { geometry: sphere(0.08).translate(0, 0.2, 0.13), colour: fur },
    ...pair((side) => ({
      geometry: sphere(0.03, 6, 4)
        .scale(0.8, 3.2, 0.5)
        .rotateZ(side * -0.2)
        .translate(side * 0.035, 0.34, 0.1),
      colour: fur,
    })),
    ...eyes(0.04, 0.23, 0.19),
    { geometry: sphere(0.04, 6, 4).translate(0, 0.13, -0.16), colour: "#ffffff" },
  ]);
}

function deer(index: number): THREE.Mesh {
  const coat = "#a8693c";
  const legs = [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => ({
      geometry: stick(0.035, 0.6).translate(side * 0.12, 0.3, end * 0.26),
      colour: "#7a4b2a",
    })),
  );
  // The first of the herd has antlers.
  const antlers =
    index === 0
      ? pair((side) => ({
          geometry: stick(0.015, 0.26)
            .rotateZ(side * -0.5)
            .translate(side * 0.08, 1.33, 0.44),
          colour: "#d9c7a6",
        }))
      : [];
  return mergedMesh([
    { geometry: sphere(0.24).scale(0.85, 0.85, 1.7).translate(0, 0.75, 0), colour: coat },
    { geometry: sphere(0.18).scale(0.8, 0.6, 1.4).translate(0, 0.66, 0.02), colour: "#e7cfa9" },
    { geometry: stick(0.07, 0.4).rotateX(0.55).translate(0, 0.98, 0.34), colour: coat },
    { geometry: sphere(0.11).scale(0.85, 0.85, 1.35).translate(0, 1.17, 0.46), colour: coat },
    ...pair((side) => ({
      geometry: sphere(0.04, 6, 4)
        .scale(0.6, 1.5, 0.4)
        .translate(side * 0.09, 1.28, 0.4),
      colour: coat,
    })),
    ...eyes(0.06, 1.2, 0.55, 0.018),
    { geometry: sphere(0.06, 6, 4).translate(0, 0.86, -0.4), colour: "#ffffff" },
    ...legs,
    ...antlers,
  ]);
}

function crab(): THREE.Mesh {
  const shell = "#e1553f";
  const legs = [-1, 1].flatMap((side) =>
    [-0.05, 0, 0.05].map((z) => ({
      geometry: stick(0.009, 0.12)
        .rotateZ(side * 1.1)
        .translate(side * 0.11, 0.04, z),
      colour: "#c4412e",
    })),
  );
  return mergedMesh([
    { geometry: sphere(0.1).scale(1, 0.5, 0.8).translate(0, 0.06, 0), colour: shell },
    ...pair((side) => ({
      geometry: sphere(0.04, 6, 4)
        .scale(1, 0.7, 1.3)
        .translate(side * 0.1, 0.07, 0.1),
      colour: shell,
    })),
    ...pair((side) => ({
      geometry: stick(0.006, 0.06).translate(side * 0.03, 0.12, 0.05),
      colour: shell,
    })),
    ...eyes(0.03, 0.155, 0.05, 0.013),
    ...legs,
  ]);
}

function lizard(): THREE.Mesh {
  const scales = "#8fae4a";
  return mergedMesh([
    { geometry: sphere(0.06).scale(0.9, 0.55, 2.4).translate(0, 0.04, 0), colour: scales },
    { geometry: sphere(0.045).scale(1, 0.7, 1.3).translate(0, 0.05, 0.17), colour: scales },
    {
      geometry: cone(0.035, 0.28, 6)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.03, -0.27),
      colour: "#7c9a3c",
    },
    ...eyes(0.03, 0.07, 0.2, 0.01),
    ...[-1, 1].flatMap((side) =>
      [-1, 1].map((end) => ({
        geometry: stick(0.012, 0.09)
          .rotateZ(side * 1.2)
          .translate(side * 0.07, 0.02, end * 0.07),
        colour: scales,
      })),
    ),
  ]);
}

function penguin(): THREE.Mesh {
  const back = "#22303c";
  return mergedMesh([
    { geometry: sphere(0.16).scale(1, 1.55, 0.95).translate(0, 0.26, 0), colour: back },
    { geometry: sphere(0.13).scale(0.95, 1.45, 0.7).translate(0, 0.24, 0.05), colour: "#f4f6f8" },
    { geometry: sphere(0.1).translate(0, 0.5, 0.01), colour: back },
    {
      geometry: cone(0.025, 0.08, 6)
        .rotateX(Math.PI / 2)
        .translate(0, 0.49, 0.13),
      colour: "#f2a541",
    },
    ...eyes(0.04, 0.53, 0.085),
    ...pair((side) => ({
      geometry: sphere(0.07, 6, 4)
        .scale(0.25, 1.4, 0.6)
        .rotateZ(side * 0.25)
        .translate(side * 0.16, 0.26, 0),
      colour: back,
    })),
    ...pair((side) => ({
      geometry: sphere(0.045, 6, 4)
        .scale(1, 0.3, 1.5)
        .translate(side * 0.06, 0.01, 0.06),
      colour: "#f2a541",
    })),
  ]);
}

function fox(): THREE.Mesh {
  const fur = "#d9662b";
  return mergedMesh([
    { geometry: sphere(0.14).scale(0.85, 0.85, 1.9).translate(0, 0.3, 0), colour: fur },
    { geometry: sphere(0.1).scale(0.8, 0.8, 1).translate(0, 0.27, 0.16), colour: "#fbefe1" },
    { geometry: sphere(0.1).translate(0, 0.44, 0.3), colour: fur },
    {
      geometry: cone(0.055, 0.14, 6)
        .rotateX(Math.PI / 2)
        .translate(0, 0.42, 0.43),
      colour: fur,
    },
    { geometry: sphere(0.018, 6, 4).translate(0, 0.42, 0.5), colour: "#1f2933" },
    ...pair((side) => ({
      geometry: cone(0.045, 0.11, 4).translate(side * 0.06, 0.56, 0.28),
      colour: fur,
    })),
    ...eyes(0.04, 0.47, 0.38),
    ...[-1, 1].flatMap((side) =>
      [-1, 1].map((end) => ({
        geometry: stick(0.028, 0.22).translate(side * 0.07, 0.11, end * 0.17),
        colour: "#3b2a22",
      })),
    ),
    // Its big bushy tail, with a white tip.
    {
      geometry: sphere(0.08).scale(0.9, 0.9, 2.6).rotateX(0.4).translate(0, 0.34, -0.42),
      colour: fur,
    },
    { geometry: sphere(0.06, 8, 6).translate(0, 0.25, -0.62), colour: "#ffffff" },
  ]);
}

const KINDS: Readonly<Record<Kind, KindStyle>> = {
  cat: { count: 1, spread: 0, reach: 0.4, build: cat },
  rabbits: { count: 3, spread: 0.7, reach: 0.22, build: rabbit },
  deer: { count: 2, spread: 1.4, reach: 0.62, build: deer },
  crabs: { count: 3, spread: 0.45, reach: 0.2, build: crab },
  lizards: { count: 2, spread: 0.6, reach: 0.24, build: lizard },
  penguins: { count: 4, spread: 0.6, reach: 0.2, build: penguin },
  fox: { count: 1, spread: 0, reach: 0.52, build: fox },
};

/** How far an animal of this kind sticks out in front (`KindStyle.reach`), metres. */
export function animalReach(name: string): number {
  return isKind(name) ? KINDS[name].reach : 0.5;
}

const isKind = (name: string): name is Kind => name in KINDS;

/** Each kind's main colour, for its dot on the corner map. */
const MAP_COLOURS: Readonly<Record<Kind, string>> = {
  cat: "#e39b52",
  rabbits: "#b9a58d",
  deer: "#a8693c",
  crabs: "#e1553f",
  lizards: "#8fae4a",
  penguins: "#22303c",
  fox: "#d9662b",
};

/** The colour of an animal's dot on the corner map, by its name ("rabbits"). */
export function animalColour(name: string): string {
  return isKind(name) ? MAP_COLOURS[name] : "#ffffff";
}

/** Whether there's art for a roaming animal of this name. */
export function hasAnimalArt(name: string): boolean {
  return isKind(name);
}

/**
 * A group of animals of a kind, by its name in the world ("rabbits"): each a mesh named
 * "animal", placed in the group each frame by `herdPose` (`poseHerd`).
 */
export function createAnimalGroup(name: string): THREE.Group {
  const group = new THREE.Group();
  if (!isKind(name)) return group;
  const style = KINDS[name];
  for (let i = 0; i < style.count; i++) {
    const animal = style.build(i);
    animal.name = "animal";
    animal.castShadow = true;
    group.add(animal);
  }
  return group;
}

/** How far one of a group strays to either side of its trail, metres: room to clear things. */
export const TRAIL_SIDE = 0.45;

/**
 * One step of a group along its trail (`along`, metres round it) towards `desired`: the short
 * way round, at most `maxStep`, or straight there when it's more than `snap` away (a new page,
 * a jump in time). Staying on the trail, it never cuts through what the trail goes round.
 */
export function followTrail(
  roams: Roaming,
  along: number,
  desired: number,
  maxStep: number,
  snap: number,
): { readonly along: number; readonly moved: number } {
  const gap = alongTo(roams, along, desired);
  if (Math.abs(gap) > snap) return { along: desired, moved: 0 };
  const moved = Math.max(-maxStep, Math.min(maxStep, gap));
  return { along: along + moved, moved };
}

/**
 * Where animal `index` of a group of kind `name` is, `t` seconds in. Walking, they follow
 * the leader in a loose line (rabbits hopping, penguins waddling, crabs sideways); stopped,
 * they spread out to graze, bask or nibble; meeting the pet (it stands `petAhead` metres in
 * front of the group), they gather round it, and the rabbits run rings round it.
 */
export function herdPose(
  name: string,
  index: number,
  mode: HerdMode,
  t: number,
  petAhead: number,
  stride = 0,
): AnimalPose {
  const style = isKind(name) ? KINDS[name] : { count: 1, spread: 0, reach: 0.5 };
  // Each animal its own place and rhythm in the group, the same every frame.
  const angle = index * 2.4 + 0.6;
  const phase = index * 1.7;
  const spread = style.spread;
  const still: AnimalPose = { x: 0, y: 0, z: 0, turn: 0, pitch: 0, roll: 0 };
  if (mode === "meeting") {
    if (name === "rabbits") {
      // Chasing: running rings round the pet, one after another.
      const round = t * 1.6 + (index * Math.PI * 2) / Math.max(1, style.count);
      return {
        ...still,
        x: Math.sin(round) * 1.1,
        z: petAhead + Math.cos(round) * 1.1,
        y: Math.abs(Math.sin(t * 9 + phase)) * 0.12,
        turn: round + Math.PI / 2,
      };
    }
    // Gathered round in front of the pet, facing it, a little closer than when grazing, but
    // never in it: their noses kept clear of its body (the cat and the fox, alone, sit back
    // from where they met it, if it stopped close).
    // (Crabs scuttle to and fro as they watch.)
    const scuttle = name === "crabs" ? Math.sin(t * 1.5 + phase) * 0.15 : 0;
    const x = Math.sin(angle) * spread * 0.8 + scuttle;
    const clear = PET_ROOM + style.reach;
    const z = Math.min(
      petAhead - Math.sqrt(Math.max(0, clear ** 2 - x ** 2)),
      Math.abs(Math.cos(angle)) * spread * 0.5,
    );
    const turn = Math.atan2(-x, petAhead - z) * 0.8;
    if (name === "penguins") {
      return { ...still, x, z, turn, roll: Math.sin(t * 4 + phase) * 0.15 };
    }
    if (name === "cat" || name === "fox") {
      // Settled down in front of it, looking up; now and then a little bounce.
      return { ...still, x, z, turn, y: Math.max(0, Math.sin(t * 1.3 + phase) * 3 - 2.85) };
    }
    if (name === "crabs") {
      return { ...still, x, z, turn: Math.PI / 2 };
    }
    return { ...still, x, z, turn };
  }
  // Out on their own: following the leader in a loose line along the trail (`z`, behind it),
  // or spread out a little at a stop. Walking, each steps in time with how far it's gone
  // (`stride`, metres), so it never slides along: standing still, it stops stepping.
  const x = Math.sin(angle) * spread;
  const z = -Math.abs(Math.cos(angle)) * spread - (mode === "walking" ? index * spread * 0.5 : 0);
  const walking = mode === "walking";
  /** A step every `metres`, for this animal. */
  const step = (metres: number) => Math.sin((stride / metres) * Math.PI + phase);
  switch (name) {
    case "rabbits": {
      const hop = walking ? Math.abs(step(0.45)) * 0.14 : 0;
      // Stopped, they nibble the grass now and then.
      const nibble = mode === "stopped" ? Math.max(0, Math.sin(t * 0.8 + phase)) * 0.3 : 0;
      return { ...still, x, z, y: hop, pitch: nibble, turn: mode === "stopped" ? angle : 0 };
    }
    case "deer": {
      // Grazing: heads down for a while, then up to look round.
      const graze = mode === "stopped" ? Math.max(0, Math.sin(t * 0.25 + phase)) * 0.35 : 0;
      const bob = walking ? Math.abs(step(0.7)) * 0.05 : 0;
      const rock = walking ? step(1.4) * 0.04 : 0;
      return {
        ...still,
        x,
        z,
        y: bob,
        pitch: graze + rock,
        turn: mode === "stopped" ? angle * 0.3 : 0,
      };
    }
    case "penguins": {
      const waddle = walking ? step(0.35) * 0.2 : 0;
      const bob = walking ? Math.abs(step(0.35)) * 0.02 : 0;
      return { ...still, x, z, y: bob, roll: waddle, turn: mode === "stopped" ? angle * 0.5 : 0 };
    }
    case "crabs": {
      // Crabs go sideways, legs scuttling.
      const scuttle = walking ? Math.abs(step(0.08)) * 0.012 : 0;
      const tilt = walking ? step(0.16) * 0.08 : 0;
      return {
        ...still,
        x,
        z,
        y: scuttle,
        roll: tilt,
        turn: Math.PI / 2 + (mode === "stopped" ? angle * 0.2 : 0),
      };
    }
    case "lizards": {
      // A lizard wriggles as it runs.
      const wriggle = walking ? step(0.3) * 0.3 : 0;
      return { ...still, x, z, turn: mode === "stopped" ? angle : wriggle };
    }
    default: {
      // The cat and the fox: a trot, bobbing and rocking with each step.
      const trot = walking ? Math.abs(step(0.32)) * 0.035 : 0;
      const rock = walking ? step(0.64) * 0.05 : 0;
      return { ...still, x, z, y: trot, pitch: rock };
    }
  }
}

/** Places each animal in a group made by `createAnimalGroup`, for this frame. */
export function poseHerd(
  group: THREE.Group,
  name: string,
  mode: HerdMode,
  t: number,
  petAhead: number,
  stride = 0,
): void {
  group.children.forEach((animal, i) => {
    const pose = herdPose(name, i, mode, t, petAhead, stride);
    animal.position.set(pose.x, pose.y, pose.z);
    animal.rotation.set(pose.pitch, pose.turn, pose.roll, "YXZ");
  });
}
