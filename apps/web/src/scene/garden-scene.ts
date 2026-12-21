import {
  ballLanding,
  bearing,
  between,
  cross,
  distance,
  DEFAULT_TUNING,
  directionAt,
  dot,
  frameAt,
  HOME,
  nightness,
  normalise,
  scale,
  STARTER_BIOMES,
  type Obstacle as PlanetObstacle,
  type PetState,
  type Point,
  type Roaming,
  type World,
  type WorldObject,
  ridingYet,
  weatherAt,
  whereAt,
  alongTo,
  bearingAlong,
  nearestStop,
  stopsAlong,
  trailAt,
  travel,
} from "@wubbo/brain";
import { followTrail, herdPose, poseHerd, TRAIL_SIDE, type HerdMode } from "./animals.ts";
import { createRailwayScene, jumpOffSpot, SEAT_HEIGHT, stationFacing } from "./railway.ts";
import * as THREE from "three/webgpu";
import { createDesktopControls } from "../player/desktop-controls.ts";
import { cameraLift, STILL, stepFeel, viewWidening, type Feel } from "../player/feel.ts";
import { mergeInputs } from "../player/joystick.ts";
import {
  PLAYER,
  standingAt,
  stepPlayer,
  yawTowards,
  type Obstacle,
  type MoveInput,
  type PlayerState,
} from "../player/movement.ts";
import { createBoat, createObjectMesh } from "./objects.ts";
import { createPlanetGround } from "./biome-ground.ts";
import { startSpotNear } from "../player/start-spot.ts";
import { createTouchControls } from "../player/touch-controls.ts";
import { obstaclesFor } from "./obstacles.ts";
import { createPetMesh } from "./pet-mesh.ts";
import { createCamp } from "./camp.ts";
import { createProps } from "./props.ts";
import { createClouds } from "./clouds.ts";
import { createPrecipitation } from "./precipitation.ts";
import {
  fishingFacing,
  nearestWater,
  rowingBoat,
  sandcastleFacing,
  swimmingPose,
} from "./outings.ts";
import { alongGround, placePet } from "./placement.ts";
import { orient, standOn, toVector } from "./planet-frame.ts";
import { buildingsOf } from "./buildings.ts";
import { createScenery } from "./scenery.ts";
import { createTallGrass } from "./tall-grass.ts";
import type { Reaction } from "./reactions.ts";
import { overHorizon } from "./horizon.ts";
import { createSky } from "./sky.ts";
import {
  easeInOut,
  fogAt,
  ORBIT_SPIN,
  orbitDistance,
  orbitPosition,
  SWOOP_SECONDS,
  swoopPosition,
} from "./orbit.ts";

/** No input at all: nothing pressed, nothing turned. */
const STILL_INPUT: MoveInput = {
  forward: 0,
  strafe: 0,
  run: false,
  jump: false,
  fly: false,
  rise: 0,
  turnYaw: 0,
  turnPitch: 0,
};

export interface GardenScene {
  /** Which graphics API the renderer ended up using. */
  readonly backend: "WebGPU" | "WebGL 2";
  /** Takes you to a spot a few steps from the pet, facing it. Every visit starts there. */
  goToPet(): void;
  /** Whether you're still up in space looking at the planet (or on the way down). */
  readonly landing: boolean;
  /** Swoops down from space to stand next to the pet; resolves once you've landed. */
  enter(): Promise<void>;
  /** Where you're standing and which way you face (a compass bearing), for the corner map. */
  whereYouAre(): { readonly at: Point; readonly facing: number };
  /**
   * Where each group of roaming animals was drawn this frame, by kind ("rabbits"), for the
   * corner map: on their trail, or gathered round the pet while it's with them.
   */
  whereAnimalsAre(): readonly { readonly name: string; readonly at: Point }[];
  /** How hard the renderer is working: frames per second, draw calls and triangles. */
  stats(): { fps: number; drawCalls: number; triangles: number };
  /** Calls `onFrame` before drawing every frame, with seconds since the last frame. */
  start(onFrame: (dtSeconds: number) => void): void;
  /** The pet reacts to a visitor: fed, patted, or the ball thrown. */
  react(kind: Reaction): void;
  /** Moves everything to match the pet and world, and sets the sky for the pet's clock. */
  update(state: PetState, world: World, dtSeconds: number, nowMs: number): void;
  /**
   * The train, for the HUD's button: whether you can get on (standing by it at a station),
   * get off (riding, and it's standing at a station) or jump off (riding between stations);
   * and getting on or off.
   */
  readonly train: {
    readonly can: "board" | "alight" | "jump" | null;
    toggle(): void;
  };
  /** Where the pet's drawn (on the train, in a building...), for the corner map. */
  whereThePetIs(): Point;
  /** Where the train's engine is, for the corner map (null with no railway). */
  whereTheTrainIs(): Point | null;
  /** Flying, for the HUD's buttons (the keyboard's G, Space and Q go straight to the controls). */
  readonly flight: {
    /** Whether you're flying right now. */
    readonly flying: boolean;
    /** Starts or stops flying, as G does. */
    toggle(): void;
    /** Climb (1), sink (-1) or hold height (0), until told otherwise. */
    setRise(rise: number): void;
  };
}

/**
 * Sets up the 3D world: renderer, camera, lights, the planet, its objects and the pet. You
 * see it in first person, walking about (the only view: drawing only what's near you leaves
 * the budget for detail).
 */
export async function createGardenScene(
  container: HTMLElement,
  world: World,
  options: { readonly landing?: boolean } = {},
): Promise<GardenScene> {
  // WebGPURenderer uses WebGPU where the browser supports it and falls back to WebGL 2.
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#bfe6f7");
  // Fog fades the distance into the sky, so what's far off needn't be drawn in detail (and
  // the camera stops drawing altogether at 150 m).
  const fog = new THREE.Fog("#bfe6f7", 30, 85);
  scene.fog = fog;

  // A page loaded in a hidden tab can report a 0×0 container; 0/0 would make the camera NaN.
  const startAspect =
    container.clientHeight > 0 ? container.clientWidth / container.clientHeight : 4 / 3;
  /** Your eyes. Nothing beyond `far` is drawn; the fog has hidden it well before then. */
  const camera = new THREE.PerspectiveCamera(45, startAspect, 0.1, 150);

  const hemi = new THREE.HemisphereLight("#e8f6ff", "#6b8f4e", 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff4e0", 2.4);
  sun.position.set(12, 20, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // Shadows cover the area around you (the light follows you), not the whole planet: sharper,
  // and cheaper.
  const shadowSize = 14;
  sun.shadow.camera.left = -shadowSize;
  sun.shadow.camera.right = shadowSize;
  sun.shadow.camera.top = shadowSize;
  sun.shadow.camera.bottom = -shadowSize;
  scene.add(sun, sun.target);
  const sky = createSky(scene, hemi, sun);
  /** Rain or snow falling around you, in the scene (it moves with your eyes, not the planet). */
  const precipitation = createPrecipitation(scene);

  /*
   * The planet turns, not the camera. The spot you're standing on is kept at the very top,
   * with the planet's centre straight below it, so near you the ground is flat, y is up and
   * the ground is at y = 0: just like the old flat garden. The camera, walking, the sky and
   * the shadows all work as they always did; walking rolls the planet under you.
   */
  const planet = new THREE.Group();
  planet.position.set(0, -world.radius, 0);
  scene.add(planet);
  /** The spot at the top, in the planet's own coordinates (where everything else is). */
  let focus: Point = HOME;
  const UP = new THREE.Vector3(0, 1, 0);
  const turnBy = new THREE.Quaternion();
  const scratch = new THREE.Vector3();

  /** Turns the planet (the shortest way) so `next` is at the top. Returns that turn. */
  function setFocus(next: Point): THREE.Quaternion {
    toVector(next, scratch).normalize().applyQuaternion(planet.quaternion);
    turnBy.setFromUnitVectors(scratch, UP);
    planet.quaternion.premultiply(turnBy);
    focus = next;
    return turnBy;
  }
  /** Where a planet point (raised `lift` metres) is in the scene. */
  function toScene(p: Point, lift = 0, out = new THREE.Vector3()): THREE.Vector3 {
    toVector(p, out).addScaledVector(toVector(frameAt(p).up, scratch), lift);
    return out.applyQuaternion(planet.quaternion).add(planet.position);
  }
  const inverse = new THREE.Quaternion();
  /** A direction in the scene (or a spot, with `asPoint`), in the planet's own coordinates. */
  function sceneToPlanet(v: THREE.Vector3, asPoint: boolean): THREE.Vector3 {
    const local = scratch.copy(v);
    if (asPoint) local.sub(planet.position);
    return local.applyQuaternion(inverse.copy(planet.quaternion).invert());
  }
  /** The planet point under a spot in the scene. */
  function toPlanet(v: THREE.Vector3): Point {
    const local = scratch
      .copy(v)
      .sub(planet.position)
      .applyQuaternion(inverse.copy(planet.quaternion).invert());
    return scale(normalise({ x: local.x, y: local.y, z: local.z }), world.radius);
  }

  const ground = createPlanetGround(world, STARTER_BIOMES);
  planet.add(ground.group);
  const scenery = createScenery(world);
  planet.add(scenery.group);
  const grass = createTallGrass(world);
  planet.add(grass.group);
  const buildings = buildingsOf(world);
  const objectMeshes = new Map<string, THREE.Group>();
  for (const object of world.objects) {
    const mesh = createObjectMesh(object);
    objectMeshes.set(object.id, mesh);
    planet.add(mesh);
  }
  /** The railway's track and train (world 20), if the world has one. */
  const railwayScene = createRailwayScene(world);
  if (railwayScene) planet.add(railwayScene.group);
  /** Which way each station faces: its platform along the track, the shelter away from it. */
  const stationFacings = new Map<string, number>(
    (world.railway?.stations ?? []).flatMap((id, i) => {
      const station = world.objects.find((o) => o.id === id);
      return world.railway && station
        ? [[id, stationFacing(world.railway, i, station.position)] as const]
        : [];
    }),
  );
  /** How tall and wide each object is drawn, for hiding it once it's round the back. */
  const OBJECT_SIZES: Readonly<Record<string, { height: number; reach: number }>> = {
    "bird tree": { height: 4.5, reach: 2.2 },
    spring: { height: 0.3, reach: 1.8 },
    "hot spring": { height: 2, reach: 1.9 },
    oasis: { height: 3.5, reach: 2.6 },
    // Roaming animals: a group spreads out a little, and the rabbits run rings round the pet.
    deer: { height: 1.5, reach: 2.2 },
    rabbits: { height: 0.5, reach: 2 },
    penguins: { height: 0.7, reach: 1.5 },
    "railway station": { height: 2.6, reach: 3.8 },
  };
  /** Small things out in the wild aren't worth drawing from further than this, metres. */
  const WILD_THINGS_DISTANCE = 70;
  /** Everything that can be hidden while it's round the back of the planet. */
  const cullables: {
    object: THREE.Object3D;
    at: () => Point;
    height: number;
    reach: number;
    maxDistance?: number;
  }[] = [
    // Grass further off than this is a blur anyway.
    ...grass.patches.map((p) => ({
      object: p.mesh,
      at: () => p.at,
      height: 1.3,
      reach: p.radius,
      maxDistance: 60,
    })),
    ...scenery.buildings.map((b) => ({ ...b, at: () => b.at })),
    ...world.objects.map((o) => {
      const size = OBJECT_SIZES[o.name] ?? { height: 1, reach: 1 };
      const mesh = objectMeshes.get(o.id) ?? new THREE.Group();
      // Where it is now (the ball moves), from its mesh: placed on the planet each frame.
      return {
        object: mesh,
        at: () => ({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }),
        ...size,
        maxDistance: WILD_THINGS_DISTANCE,
      };
    }),
  ];
  const cameraOnPlanet = new THREE.Vector3();
  const lastRefresh = new THREE.Vector3(Infinity, Infinity, Infinity);
  /** Hides what's round the back of the planet from the camera, and shows what's come round. */
  function cullBehindPlanet() {
    cameraOnPlanet
      .copy(camera.position)
      .sub(planet.position)
      .applyQuaternion(inverse.copy(planet.quaternion).invert());
    const from = { x: cameraOnPlanet.x, y: cameraOnPlanet.y, z: cameraOnPlanet.z };
    for (const c of cullables) {
      const at = c.at();
      const far = Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z) - c.reach;
      c.object.visible =
        far <= (c.maxDistance ?? Infinity) && overHorizon(from, at, c.height, c.reach);
    }
    // The batches of trees, flowers and so on are repacked once the camera has moved a few
    // metres: often enough that nothing pops in, rarely enough to cost nothing.
    if (cameraOnPlanet.distanceTo(lastRefresh) > 3) {
      lastRefresh.copy(cameraOnPlanet);
      scenery.refresh(from);
      ground.refresh(from);
      railwayScene?.refresh(from);
    }
  }

  /**
   * Which way each object faces: a building's doormat faces out of its door, a station along
   * its track, the rest south.
   */
  const objectFacing = (id: string) =>
    buildings.find((b) => b.kind === id)?.facing ?? stationFacings.get(id) ?? Math.PI;
  /**
   * Fishing, the pet looks out across the water rather than the way it came; building a
   * sandcastle, it has its back to the water, building up the beach.
   */
  function facingTheLake(
    state: PetState,
    waters: World["waters"],
    placement: ReturnType<typeof placePet>,
  ): ReturnType<typeof placePet> {
    const { activity } = state;
    if (activity.kind !== "performing") return placement;
    const { id } = activity.commitment.action;
    const look =
      id === "fish"
        ? fishingFacing(placement.position, waters)
        : id === "sandcastle"
          ? sandcastleFacing(placement.position, waters)
          : null;
    return look === null
      ? placement
      : { ...placement, facing: directionAt(placement.position, look) };
  }

  /**
   * Each group of roaming animals as drawn: how far along its trail it is (`along`), which way
   * along it it last went (`dir`), how far it has walked (`stride`, for its steps) and which
   * way it faces. It follows its trail to where it should be (trotting over to meet the pet,
   * catching up after), so it never cuts through a building or a tree.
   */
  const herds = new Map<
    string,
    {
      name: string;
      along: number;
      route: number;
      dir: number;
      stride: number;
      at: Point;
      heading: number;
    }
  >();
  /** How fast a group trots along its trail to meet the pet or catch up, metres a second. */
  const HERD_TROT = 2.2;
  /** Further than this along its trail from where it should be, it's just put there, metres. */
  const HERD_SNAP = 80;
  /** How near the pet has to be on its way to meet them before they come over, metres. */
  const HERD_COMES = 25;
  const herdInverse = new THREE.Matrix4();
  const herdLocal = new THREE.Vector3();
  /** The planet's middle, in its own coordinates. */
  const CENTRE: Point = { x: 0, y: 0, z: 0 };
  function placeHerd(
    object: WorldObject,
    roams: Roaming,
    mesh: THREE.Group,
    state: PetState,
    nowMs: number,
    t: number,
    dt: number,
  ) {
    const where = whereAt(roams, nowMs);
    const { activity } = state;
    const withPet =
      activity.kind !== "idle" && activity.commitment.objectId === object.id ? activity : null;
    const { target } = withPet?.commitment ?? {};
    // The pet's coming to see them: they walk their trail to the stop where it'll meet them.
    const coming =
      withPet !== null &&
      target !== undefined &&
      (withPet.kind === "performing" || distance(state.position, target) < HERD_COMES);
    // (TypeScript follows `coming` back to its checks: `target` is known to be there here.)
    const desired = coming
      ? (stopsAlong(roams)[nearestStop(roams, target)] ?? where.along)
      : where.along;
    const prev = herds.get(object.id);
    // As fast as their trail moves on (at a high speed, it races), and a trot on top.
    const routeStep = prev ? Math.abs(alongTo(roams, prev.route, where.along)) : 0;
    const step = prev
      ? followTrail(roams, prev.along, desired, HERD_TROT * dt + routeStep, HERD_SNAP)
      : { along: desired, moved: 0 };
    const dir = step.moved !== 0 ? Math.sign(step.moved) : (prev?.dir ?? 1);
    const stride = (prev?.stride ?? 0) + Math.abs(step.moved);
    const arrived = Math.abs(alongTo(roams, step.along, desired)) < 0.05;
    const meeting = arrived && coming && withPet.kind === "performing";
    const mode: HerdMode = meeting
      ? "meeting"
      : Math.abs(step.moved) > 1e-4 || (arrived && where.moving && !coming)
        ? "walking"
        : "stopped";
    const spot = trailAt(roams, step.along);
    const petAhead = meeting ? distance(spot.position, petSpot) : 0;
    const heading = meeting
      ? petAhead > 0.05
        ? bearing(spot.position, petSpot)
        : (prev?.heading ?? spot.heading)
      : mode === "walking"
        ? spot.heading + (dir < 0 ? Math.PI : 0)
        : arrived && !coming
          ? where.heading
          : (prev?.heading ?? spot.heading);
    // Turn the short way round, eased.
    const from = prev?.heading ?? heading;
    const turn = Math.atan2(Math.sin(heading - from), Math.cos(heading - from));
    const eased = prev ? from + turn * (1 - Math.exp(-dt * 6)) : heading;
    herds.set(object.id, {
      name: object.name,
      along: step.along,
      route: where.along,
      dir,
      stride,
      at: spot.position,
      heading: eased,
    });
    toVector(spot.position, mesh.position);
    standOn(spot.position, eased, mesh.quaternion);
    if (!mesh.visible) return;
    if (meeting) {
      poseHerd(mesh, object.name, "meeting", t, petAhead, stride);
      return;
    }
    // Out on their own: each on the trail, a little behind the one in front, a step to the side.
    mesh.updateMatrix();
    herdInverse.copy(mesh.matrix).invert();
    mesh.children.forEach((animal, i) => {
      const pose = herdPose(object.name, i, mode, t, 0, stride);
      const own = trailAt(roams, step.along - dir * Math.max(0, -pose.z));
      const facing = own.heading + (dir < 0 ? Math.PI : 0);
      const side = Math.max(-TRAIL_SIDE, Math.min(TRAIL_SIDE, pose.x));
      toVector(travel(own.position, facing + Math.PI / 2, side), herdLocal).applyMatrix4(
        herdInverse,
      );
      animal.position.set(herdLocal.x, herdLocal.y + pose.y, herdLocal.z);
      // Turned as its bit of trail goes, against the group's way (bearings go clockwise).
      // (As a bearing where the group is: by a pole, two metres off is a different north.)
      const carried = bearingAlong(spot.position, CENTRE, directionAt(own.position, facing));
      const relative = mode === "walking" ? carried - eased : 0;
      animal.rotation.set(pose.pitch, pose.turn - relative, pose.roll, "YXZ");
    });
  }

  /** A planet point raised `lift` metres, in the planet's own coordinates. */
  function raised(p: Point, lift: number, out: THREE.Vector3): THREE.Vector3 {
    return toVector(p, out).addScaledVector(toVector(frameAt(p).up, scratch), lift);
  }
  /** The top of the planet in the scene: where you're standing. */
  const ORIGIN = new THREE.Vector3(0, 0, 0);

  const pet = createPetMesh();
  planet.add(pet.group);
  const camp = createCamp();
  planet.add(camp.group);
  /** The bowl, ball and tub the pet spawns where it is, and a ball a visitor throws it. */
  const props = createProps();
  planet.add(props.group);
  /** Clouds over the whole planet, gathering where the weather's bad. */
  const clouds = createClouds(world);
  planet.add(clouds.mesh);
  let cloudsUpdatedAt = -Infinity;
  /** The pet's boat: out on the water only while it's rowing. */
  const boatMesh = createBoat();
  boatMesh.visible = false;
  planet.add(boatMesh);
  /** When the current boat trip started (seconds into the page), so the boat rows on smoothly. */
  let rowingSince: number | null = null;
  /** When the current swim started, likewise. */
  let swimmingSince: number | null = null;
  /** Which way the pet is drawn facing (eased towards where it's heading), along the ground. */
  let facing: Point = directionAt(focus, 0);
  let elapsed = 0;
  /** Where the ball was last frame, and the throw it's flying through, if any. */
  setFocus(focus);

  // Follow the container's size, not just the window's: an embedded view (or a panel being
  // dragged) can change size without a window "resize" event, which used to leave a stale,
  // oversized canvas showing only its top-left corner of sky.
  const fit = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  new ResizeObserver(fit).observe(container);

  /** You, walking: always at the top of the planet (x and z are only this frame's step). */
  let player: PlayerState = standingAt(0, 0, 0);
  /** The bob, landing dip and run-widening of the walking camera. */
  let feel: Feel = STILL;
  /** The camera's normal field of view, degrees. */
  const FOV = 45;
  /** Where the brain has the pet, and where it's drawn (inside, on its bed, say). */
  let petAt: Point = focus;
  let petSpot: Point = focus;
  /** Where the pet's drawn this frame: its placement, glided to when that jumps. */
  let drawnAt: Point = focus;
  /** Which way the pet is turning to face (where it's heading, or out of the door indoors). */
  let petFacing: Point = directionAt(focus, 0);
  let latestWorld = world;
  /** Whether you've been put next to the pet yet (on the first update, once it's known). */
  let arrived = false;
  /**
   * Where you are: up in space looking at the whole planet (`landing`), on the way down
   * (`swooping`), or on the ground (`walking`). Every visit starts in space if asked to.
   */
  let view: "landing" | "swooping" | "walking" = options.landing ? "landing" : "walking";
  const walking = () => view === "walking";
  const keyboardAndMouse = createDesktopControls(renderer.domElement, walking);
  const touch = createTouchControls(renderer.domElement, walking);

  // Up in space: the planet turns slowly, and dragging spins it.
  let orbitAngle = 0;
  let spinning: { x: number } | null = null;
  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (view === "landing") spinning = { x: event.clientX };
  });
  window.addEventListener("pointermove", (event) => {
    if (!spinning) return;
    orbitAngle -= (event.clientX - spinning.x) * 0.006;
    spinning = { x: event.clientX };
  });
  window.addEventListener("pointerup", () => {
    spinning = null;
  });
  /** The swoop down: when it started, where the camera was, and what to do on landing. */
  let swoop: {
    startedAt: number;
    from: THREE.Vector3;
    turn: THREE.Quaternion;
    landed: () => void;
  } | null = null;
  /** A big pin over the pet, to find it from space. Only up there and on the way down. */
  const pin = landingPin();
  planet.add(pin);
  /** Keyboard, mouse and touch together. */
  // The HUD's Fly button and its climb and sink buttons, as a third set of controls.
  let flyPressed = false;
  let screenRise = 0;
  const readControls = (dtSeconds: number) => {
    const buttons = { ...STILL_INPUT, fly: flyPressed, rise: screenRise };
    flyPressed = false;
    return mergeInputs(mergeInputs(keyboardAndMouse.read(dtSeconds), touch.read()), buttons);
  };
  const look = new THREE.Euler(0, 0, 0, "YXZ");

  /** Whether you're riding the train, and the pet's clock when it was last drawn. */
  let riding = false;
  let trainClock = 0;
  /** Which way your carriage faced last frame, as a yaw in the scene (null: just got on). */
  let rideYaw: number | null = null;
  /** A compass bearing at a planet point, as a yaw in the scene (0 looks towards -z). */
  function sceneYaw(at: Point, heading: number): number {
    const way = toVector(directionAt(at, heading), new THREE.Vector3());
    way.applyQuaternion(planet.quaternion);
    return Math.atan2(-way.x, -way.z);
  }
  /** How near the train you have to be, at a station, to get on: metres from a carriage... */
  const BOARDING_REACH = 6;
  /** ...or from the middle of the platform (it's 7 m long): standing on it or by it. */
  const PLATFORM_REACH = 10;
  /** What you can do about the train just now, for the HUD's button. */
  function trainChoice(): "board" | "alight" | "jump" | null {
    if (!railwayScene) return null;
    const standing = railwayScene.standingAt(trainClock);
    if (riding) return standing ? "alight" : "jump";
    if (!standing || player.flying) return null;
    // On or by the platform, or beside a carriage.
    const near =
      distance(focus, standing.position) < PLATFORM_REACH ||
      [0, 1].some(
        (i) => distance(focus, railwayScene.seat(i as 0 | 1, trainClock).position) < BOARDING_REACH,
      );
    return near ? "board" : null;
  }

  /**
   * Gets you off the train: onto the platform if it's standing at a station, otherwise with a
   * jump, down beside the track on the side you're looking towards.
   */
  function leaveTrain() {
    if (!riding || !railwayScene) return;
    riding = false;
    const station = railwayScene.standingAt(trainClock);
    if (station) {
      setFocus(station.position);
      player = { ...player, x: 0, y: 0, z: 0, velocityY: 0, grounded: true };
      return;
    }
    setFocus(jumpOffSpot(railwayScene.seat(1, trainClock), player.yaw - (rideYaw ?? player.yaw)));
    player = {
      ...player,
      x: 0,
      z: 0,
      y: SEAT_HEIGHT,
      velocityY: PLAYER.jumpSpeed * 0.7,
      grounded: false,
    };
  }

  /**
   * Puts you a few steps from the pet, facing it: in front of it if that's open. (Indoors it
   * faces out of the door, so you start outside the door, looking in.)
   */
  function goToPet() {
    riding = false;
    const inFront = bearingOf(petAt, alongGround(petAt, petFacing));
    setFocus(startSpotNear(latestWorld, petAt, inFront));
    const petNow = toScene(petSpot);
    player = {
      ...standingAt(0, 0, yawTowards({ x: 0, z: 0 }, { x: petNow.x, z: petNow.z })),
      pitch: -0.12,
    };
    feel = STILL;
  }
  /** The compass bearing of a direction along the ground at a point. */
  function bearingOf(at: Point, direction: Point): number {
    const { north, east } = frameAt(at);
    return Math.atan2(dot(direction, east), dot(direction, north));
  }

  /** Planet obstacles near you, as flat shapes around the top where you are. */
  function flatObstacles(obstacles: readonly PlanetObstacle[]): Obstacle[] {
    const nearby: Obstacle[] = [];
    const at = new THREE.Vector3();
    const forward = new THREE.Vector3();
    for (const o of obstacles) {
      if (dot(normalise(o.at), normalise(focus)) < Math.cos(15 / world.radius)) continue;
      toScene(o.at, 0, at);
      if (o.shape === "circle") {
        nearby.push({ shape: "circle", x: at.x, z: at.z, radius: o.radius, height: o.height });
      } else {
        toVector(directionAt(o.at, o.facing), forward).applyQuaternion(planet.quaternion);
        nearby.push({
          shape: "box",
          x: at.x,
          z: at.z,
          halfWidth: o.halfWidth,
          halfDepth: o.halfDepth,
          height: o.height,
          turn: Math.atan2(forward.x, forward.z),
        });
      }
    }
    return nearby;
  }

  /** Puts the camera at your eyes, looking where you look. */
  const walkingEyes = new THREE.Vector3();
  const walkingTurn = new THREE.Quaternion();
  const PLANET_CENTRE = new THREE.Vector3(0, -world.radius, 0);
  /** Lets the camera see far (from space) or near (walking), and the fog with it. */
  function setReach(height: number) {
    const reach = fogAt(Math.max(0, height));
    fog.near = reach.near;
    fog.far = reach.far;
    const far = Math.max(150, reach.far + world.radius);
    if (Math.abs(camera.far - far) > 1) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  }

  function placeCamera(dt: number) {
    look.set(player.pitch, player.yaw, 0);
    walkingEyes.set(player.x, player.y + PLAYER.eyeHeight + cameraLift(feel), player.z);
    walkingTurn.setFromEuler(look);
    // The pin over the pet bobs while you're up there, and shrinks away as you land.
    pin.visible = view !== "walking";
    if (pin.visible) {
      const shrink = swoop ? 1 - easeInOut((elapsed - swoop.startedAt) / SWOOP_SECONDS) : 1;
      raised(petSpot, 7 + Math.sin(elapsed * 2) * 1.2, pin.position);
      standOn(petSpot, Math.PI, pin.quaternion);
      // Big from space; it shrinks away as you come down.
      pin.scale.setScalar(Math.max(0.01, 2.2 * shrink));
    }
    if (view === "landing") {
      orbitAngle += dt * ORBIT_SPIN;
      const at = orbitPosition(world.radius, orbitAngle, orbitDistance(camera.fov, camera.aspect));
      camera.position.set(at.x, at.y, at.z);
      camera.lookAt(PLANET_CENTRE);
      setReach(camera.position.y);
      return;
    }
    if (view === "swooping" && swoop) {
      const t = (elapsed - swoop.startedAt) / SWOOP_SECONDS;
      const at = swoopPosition(swoop.from, walkingEyes, t);
      camera.position.set(at.x, at.y, at.z);
      camera.quaternion.slerpQuaternions(swoop.turn, walkingTurn, easeInOut(t));
      setReach(camera.position.y);
      if (t >= 1) {
        view = "walking";
        swoop.landed();
        swoop = null;
        setReach(0);
      }
      return;
    }
    camera.position.copy(walkingEyes);
    camera.quaternion.copy(walkingTurn);
    // Running widens the view a little.
    const fov = FOV + viewWidening(feel);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  let fps = 60;
  let drawCalls = 0;
  let triangles = 0;

  // `isWebGPUBackend` exists on the backend at runtime but isn't in the type definitions.
  const backendInfo = renderer.backend as unknown as { isWebGPUBackend?: boolean };

  return {
    backend: backendInfo.isWebGPUBackend ? "WebGPU" : "WebGL 2",

    stats() {
      return { fps: Math.round(fps), drawCalls, triangles };
    },

    goToPet,

    get landing() {
      return view !== "walking";
    },

    enter() {
      if (view !== "landing") return Promise.resolve();
      return new Promise((resolve) => {
        swoop = {
          startedAt: elapsed,
          from: camera.position.clone(),
          turn: camera.quaternion.clone(),
          landed: resolve,
        };
        view = "swooping";
      });
    },

    train: {
      get can() {
        return trainChoice();
      },
      toggle() {
        const choice = trainChoice();
        if (choice === "board") {
          riding = true;
          rideYaw = null;
        } else if (choice !== null) {
          leaveTrain();
        }
      },
    },

    whereThePetIs() {
      return petSpot;
    },

    whereTheTrainIs() {
      return railwayScene ? railwayScene.seat(0, trainClock).position : null;
    },

    whereAnimalsAre() {
      return [...herds.values()].map(({ name, at }) => ({ name, at }));
    },

    whereYouAre() {
      // Which way you face, from the scene (yaw) to the planet's own directions.
      const ahead = sceneToPlanet(
        new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)),
        false,
      );
      return { at: focus, facing: bearingOf(focus, { x: ahead.x, y: ahead.y, z: ahead.z }) };
    },

    start(onFrame) {
      let last = performance.now();
      void renderer.setAnimationLoop((now) => {
        // The full gap goes to the simulation (so no time is lost on slow frames or after the
        // tab was hidden); `update` caps it for animation. A frame without a usable timestamp
        // (it happens in hidden tabs) counts as no time at all, never as NaN.
        const time = Number.isFinite(now) ? now : performance.now();
        const dt = Math.max(0, (time - last) / 1000);
        last = time;
        onFrame(dt);
        placeCamera(Math.min(dt, 0.1));
        renderer.render(scene, camera);
        // For ?stats: what that frame cost (read now, before the next frame resets it).
        drawCalls = renderer.info.render.drawCalls;
        triangles = renderer.info.render.triangles;
        if (dt > 0) fps += (1 / dt - fps) * 0.05;
      });
    },

    react(kind) {
      pet.react(kind, elapsed);
      // A throw: the pet's ball pops up and flies from you to land near it.
      if (kind === "throw") {
        props.throwBall(focus, ballLanding(latestWorld, petAt, Math.random), elapsed);
      }
    },

    flight: {
      get flying() {
        return player.flying;
      },
      toggle() {
        flyPressed = true;
      },
      setRise(rise) {
        screenRise = rise;
      },
    },

    update(state, currentWorld, frameSeconds, nowMs) {
      // A long gap would make animations jump; cap the step they see.
      const dt = Number.isFinite(frameSeconds) ? Math.min(frameSeconds, 0.1) : 0;
      elapsed += dt;
      latestWorld = currentWorld;
      // The weather where you are: the sky, the fog, and what's falling around you.
      const here = weatherAt(currentWorld, focus, nowMs);
      sky.update(nowMs, ORIGIN, camera.position, here);
      const falling = here.falling === "none" ? 0 : here.intensity;
      if (view === "walking") {
        // Rain and snow close the view in.
        fog.near = 30 - 14 * falling;
        fog.far = 85 - 30 * falling;
      }
      precipitation.update(
        camera.position,
        view === "landing" ? "none" : here.falling,
        here.intensity,
        dt,
      );
      if (elapsed - cloudsUpdatedAt > 0.5) {
        cloudsUpdatedAt = elapsed;
        clouds.update(nowMs);
      }
      scenery.setNight(nightness(nowMs, DEFAULT_TUNING));

      // The train, where the timetable has it.
      railwayScene?.update(nowMs);
      trainClock = nowMs;
      for (const object of currentWorld.objects) {
        const mesh = objectMeshes.get(object.id);
        if (!mesh) continue;
        if (object.roams) {
          placeHerd(object, object.roams, mesh, state, nowMs, elapsed, frameSeconds);
          continue;
        }
        toVector(object.position, mesh.position);
        standOn(object.position, objectFacing(object.id), mesh.quaternion);
      }
      // Rowing: the brain has the pet on the shore of the nearest lake; its boat pops into the
      // water there and rows out and round, with the pet in it.
      const rowingFrom =
        state.activity.kind === "performing" &&
        state.activity.commitment.objectId === null &&
        state.activity.commitment.action.id === "row"
          ? state.activity.commitment.target
          : null;
      const lake = rowingFrom ? nearestWater(rowingFrom, currentWorld.waters) : null;
      const rowing = rowingFrom !== null && lake !== null;
      if (rowing) rowingSince ??= elapsed;
      else rowingSince = null;
      const boat =
        rowingFrom && lake && rowingSince !== null
          ? rowingBoat(lake, rowingFrom, elapsed - rowingSince)
          : null;
      boatMesh.visible = boat !== null;
      if (boat && rowingSince !== null) {
        // A quick grow from nothing, like the pet's other things (props.ts).
        const grow = Math.min(1, (elapsed - rowingSince) / 0.3);
        boatMesh.scale.setScalar(Math.max(0.01, grow * (1 + Math.sin(grow * Math.PI) * 0.15)));
        // Afloat: the lake's surface is a little above the ground.
        raised(boat.position, 0.12, boatMesh.position);
        standOn(boat.position, boat.facing, boatMesh.quaternion);
        // The oars out over the water either side, sweeping together with each stroke.
        boatMesh.children
          .filter((child) => child.name === "oar")
          .forEach((oar, i) => {
            const side = i === 0 ? -1 : 1;
            oar.rotation.set(Math.sin(elapsed * 2.2) * 0.5, 0, side * 1.15);
            oar.position.x = side * 0.7;
          });
      }

      // Inside a building, the pet is drawn in there (on its bed, at the workbench) rather
      // than at the door, where the brain has it.
      const { activity } = state;
      const insideKind =
        activity.kind === "performing" && activity.commitment.objectId !== null
          ? activity.commitment.objectId
          : null;
      const building = insideKind ? buildings.find((b) => b.kind === insideKind) : undefined;
      // Swimming: the brain has it at the water's edge; it's drawn out in the water, paddling,
      // low enough to be half under, bobbing gently.
      const swimFrom =
        activity.kind === "performing" &&
        activity.commitment.objectId === null &&
        activity.commitment.action.id === "swim"
          ? activity.commitment.target
          : null;
      const swimLake = swimFrom ? nearestWater(swimFrom, currentWorld.waters) : null;
      if (swimFrom && swimLake) swimmingSince ??= elapsed;
      else swimmingSince = null;
      const swim =
        swimFrom && swimLake && swimmingSince !== null
          ? swimmingPose(swimLake, swimFrom, elapsed - swimmingSince)
          : null;
      // On the train: sat in the first carriage once it's left the platform.
      const ride =
        activity.kind === "performing" && activity.commitment.action.ride && currentWorld.railway
          ? activity
          : null;
      const onTrain =
        ride?.commitment.action.ride &&
        currentWorld.railway &&
        ride.commitment.objectId !== null &&
        railwayScene &&
        ridingYet(
          currentWorld.railway,
          ride.commitment.objectId,
          ride.commitment.action.ride.to,
          ride.commitment.action.durationSeconds,
          ride.commitment.action.durationSeconds - ride.remainingSeconds,
        )
          ? railwayScene.seat(0, nowMs)
          : null;
      const placement = onTrain
        ? {
            position: onTrain.position,
            lift: SEAT_HEIGHT,
            facing: directionAt(onTrain.position, onTrain.heading),
          }
        : building
          ? building.inside
          : boat && rowing
            ? // Sat in the boat, out on the water.
              {
                position: boat.position,
                lift: 0.3,
                facing: directionAt(boat.position, boat.facing),
              }
            : swim
              ? {
                  position: swim.position,
                  lift: -0.38 + Math.sin(elapsed * 2.1) * 0.04,
                  facing: directionAt(swim.position, swim.facing),
                }
              : facingTheLake(
                  state,
                  currentWorld.waters,
                  placePet(state, facing, { objects: currentWorld.objects, lastDrawn: petSpot }),
                );
      // Turn the short way round towards where it's heading, eased.
      const up = frameAt(placement.position).up;
      const current = alongGround(placement.position, facing);
      const wanted = alongGround(placement.position, placement.facing);
      const angle = Math.atan2(dot(up, cross(current, wanted)), dot(current, wanted));
      turnBy.setFromAxisAngle(toVector(up, scratch), angle * (1 - Math.exp(-dt * 10)));
      const turned = toVector(current, new THREE.Vector3()).applyQuaternion(turnBy);
      facing = alongGround(placement.position, { x: turned.x, y: turned.y, z: turned.z });
      // Where the pet's drawn can jump (stepping in through a door, standing back from the
      // tree it's finished with): glide there quickly rather than pop. Walking pace is far
      // smaller than a jump, so ordinary moves are followed exactly.
      const jump = distance(drawnAt, placement.position);
      drawnAt =
        jump > 0.25 && jump < 20
          ? between(drawnAt, placement.position, 1 - Math.exp(-dt * 9))
          : placement.position;
      raised(drawnAt, placement.lift, pet.group.position);
      orient(up, facing, pet.group.quaternion);
      petSpot = drawnAt;
      petAt = state.position;
      petFacing = placement.facing;
      pet.animate(state, elapsed, dt);
      camp.update(state, placement.position, facing, elapsed);
      props.update(state, drawnAt, facing, elapsed);
      grass.update(
        placement.position,
        activity.kind === "moving",
        activity.kind === "performing" && activity.commitment.action.id === "hide",
        focus,
      );

      // A marker floats over the building the pet's in: walk in to see it curled up inside.
      scenery.setInside(building ? building.kind : null, elapsed);

      // The birds circle every bird tree, and hop about when the pet comes to chat.
      for (const object of currentWorld.objects) {
        if (object.name !== "bird tree") continue;
        const tree = objectMeshes.get(object.id);
        if (!tree?.visible) continue;
        const chatting =
          state.activity.kind === "performing" && state.activity.commitment.objectId === object.id;
        tree.children
          .filter((child) => child.name === "bird")
          .forEach((bird, i) => {
            const angle = elapsed * (chatting ? 1.6 : 0.6) + i * Math.PI;
            const hop = chatting ? Math.abs(Math.sin(elapsed * 8 + i)) * 0.3 : 0;
            // Flapping, rising a touch on each downstroke; faster when they're excited.
            const flap = Math.sin(elapsed * (chatting ? 22 : 14) + i * 1.3);
            bird.position.set(
              Math.cos(angle) * 1.7,
              3.1 + hop + i * 0.4 + flap * 0.03,
              Math.sin(angle) * 1.7,
            );
            // Facing the way it's flying round: along the circle (its front is +z).
            bird.rotation.y = -angle;
            const wings = bird.getObjectByName("wings");
            if (wings) wings.scale.y = flap;
          });
      }

      // The first time the pet is known, start next to it.
      if (!arrived) {
        arrived = true;
        goToPet();
      }

      // If anything ever ends up somewhere impossible (NaN), nothing can be drawn and every
      // later step keeps it there: put things back instead.
      if (
        !Number.isFinite(planet.quaternion.lengthSq()) ||
        !Number.isFinite(focus.x + focus.y + focus.z)
      ) {
        planet.quaternion.identity();
        focus = petSpot;
        setFocus(petSpot);
      }
      if (!Number.isFinite(player.y + player.yaw + player.pitch)) goToPet();

      // Riding the train: sat in the second carriage, looking about as you like, carried
      // round the planet with it. Jump (or take off flying) and you're off, any time.
      if (riding && railwayScene) {
        const seat = railwayScene.seat(1, nowMs);
        setFocus(seat.position);
        // Your view turns with the carriage round the bends, and starts out facing forward.
        const carriageYaw = sceneYaw(seat.position, seat.heading);
        const turned = rideYaw === null ? carriageYaw - player.yaw : carriageYaw - rideYaw;
        rideYaw = carriageYaw;
        player = { ...player, yaw: player.yaw + turned };
        const input = readControls(dt);
        const looked = stepPlayer(
          player,
          { ...STILL_INPUT, turnYaw: input.turnYaw, turnPitch: input.turnPitch },
          dt,
          { obstacles: [] },
        );
        player = { ...looked, x: 0, z: 0, y: SEAT_HEIGHT, velocityY: 0, grounded: true };
        feel = STILL;
        if (input.jump || input.fly) {
          leaveTrain();
          if (input.fly) player = { ...player, flying: true };
        }
        cullBehindPlanet();
        return;
      }

      // Walking: step on the flat ground at the top, bumping into things, then roll the planet
      // so you're back on top. You can walk all the way round and come back.
      const before = player;
      const stepped = stepPlayer(player, readControls(dt), dt, {
        obstacles: flatObstacles(obstaclesFor(currentWorld, placement.position, focus)),
      });
      feel = stepFeel(feel, before, stepped, dt);
      if (stepped.x !== 0 || stepped.z !== 0) {
        setFocus(toPlanet(new THREE.Vector3(stepped.x, 0, stepped.z)));
      }
      player = { ...stepped, x: 0, z: 0 };

      cullBehindPlanet();
    },
  };
}

/** A big pink pin, pointing down at the pet: easy to spot on the planet from space. */
function landingPin(): THREE.Group {
  const group = new THREE.Group();
  // Unlit, so it shows the same by day and night and from any side.
  const material = new THREE.MeshBasicMaterial({ color: "#ff6b8b" });
  const point = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3.2, 16), material);
  point.rotation.x = Math.PI;
  point.position.y = 1.6;
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 14), material);
  head.position.y = 3.6;
  group.add(point, head);
  group.visible = false;
  return group;
}
