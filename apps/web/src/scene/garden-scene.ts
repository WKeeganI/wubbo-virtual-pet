import {
  cross,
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
  type World,
} from "@wubbo/brain";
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
  type PlayerState,
} from "../player/movement.ts";
import { createObjectMesh } from "./objects.ts";
import { createPlanetGround } from "./biome-ground.ts";
import { startSpotNear } from "../player/start-spot.ts";
import { createTouchControls } from "../player/touch-controls.ts";
import { obstaclesFor } from "./obstacles.ts";
import { createPetMesh } from "./pet-mesh.ts";
import { createCamp } from "./camp.ts";
import { fishingFacing, mooredBoat, rowingBoat } from "./outings.ts";
import { alongGround, placePet } from "./placement.ts";
import { orient, standOn, toVector } from "./planet-frame.ts";
import { buildingsOf } from "./buildings.ts";
import { createScenery } from "./scenery.ts";
import { createTallGrass } from "./tall-grass.ts";
import { ballFlight, type Reaction } from "./reactions.ts";
import { overHorizon } from "./horizon.ts";
import { createSky } from "./sky.ts";

export interface GardenScene {
  /** Which graphics API the renderer ended up using. */
  readonly backend: "WebGPU" | "WebGL 2";
  /** Takes you to a spot a few steps from the pet, facing it. Every visit starts there. */
  goToPet(): void;
  /** Where you're standing and which way you face (a compass bearing), for the corner map. */
  whereYouAre(): { readonly at: Point; readonly facing: number };
  /** How hard the renderer is working: frames per second, draw calls and triangles. */
  stats(): { fps: number; drawCalls: number; triangles: number };
  /** Calls `onFrame` before drawing every frame, with seconds since the last frame. */
  start(onFrame: (dtSeconds: number) => void): void;
  /** The pet reacts to a visitor: fed, patted, or the ball thrown. */
  react(kind: Reaction): void;
  /** Moves everything to match the pet and world, and sets the sky for the pet's clock. */
  update(state: PetState, world: World, dtSeconds: number, nowMs: number): void;
}

/**
 * Sets up the 3D world: renderer, camera, lights, the planet, its objects and the pet. You
 * see it in first person, walking about (the only view: drawing only what's near you leaves
 * the budget for detail).
 */
export async function createGardenScene(
  container: HTMLElement,
  world: World,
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
  scene.fog = new THREE.Fog("#bfe6f7", 30, 85);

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
  /** How tall and wide each object is drawn, for hiding it once it's round the back. */
  const OBJECT_SIZES: Readonly<Record<string, { height: number; reach: number }>> = {
    tree: { height: 4.5, reach: 2.2 },
    pond: { height: 0.3, reach: 2.6 },
  };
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
      const size = OBJECT_SIZES[o.id] ?? { height: 1, reach: 1 };
      const mesh = objectMeshes.get(o.id) ?? new THREE.Group();
      // Where it is now (the ball moves), from its mesh: placed on the planet each frame.
      return {
        object: mesh,
        at: () => ({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }),
        ...size,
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
    }
  }

  /** Which way each object faces: a building's doormat faces out of its door, the rest south. */
  const objectFacing = (id: string) => buildings.find((b) => b.kind === id)?.facing ?? Math.PI;
  /** Fishing, the pet looks out across the water rather than the way it came. */
  function facingTheLake(
    state: PetState,
    waters: World["waters"],
    placement: ReturnType<typeof placePet>,
  ): ReturnType<typeof placePet> {
    const { activity } = state;
    if (activity.kind !== "performing" || activity.commitment.action.id !== "fish") {
      return placement;
    }
    const look = fishingFacing(placement.position, waters);
    return look === null
      ? placement
      : { ...placement, facing: directionAt(placement.position, look) };
  }

  /** A planet point raised `lift` metres, in the planet's own coordinates. */
  function raised(p: Point, lift: number, out: THREE.Vector3): THREE.Vector3 {
    return toVector(p, out).addScaledVector(toVector(frameAt(p).up, scratch), lift);
  }
  const distanceBetween = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  /** The top of the planet in the scene: where you're standing. */
  const ORIGIN = new THREE.Vector3(0, 0, 0);

  const pet = createPetMesh();
  planet.add(pet.group);
  const camp = createCamp();
  planet.add(camp.group);
  /** When the current boat trip started (seconds into the page), so the boat rows on smoothly. */
  let rowingSince: number | null = null;
  /** Which way the pet is drawn facing (eased towards where it's heading), along the ground. */
  let facing: Point = directionAt(focus, 0);
  let elapsed = 0;
  /** Where the ball was last frame, and the throw it's flying through, if any. */
  let ballAt: Point | null = null;
  let ballThrow: { from: Point; to: Point; startedAt: number } | null = null;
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
  /** Which way the pet is turning to face (where it's heading, or out of the door indoors). */
  let petFacing: Point = directionAt(focus, 0);
  let latestWorld = world;
  /** Whether you've been put next to the pet yet (on the first update, once it's known). */
  let arrived = false;
  const always = () => true;
  const keyboardAndMouse = createDesktopControls(renderer.domElement, always);
  const touch = createTouchControls(renderer.domElement, always);
  /** Keyboard, mouse and touch together. */
  const readControls = (dtSeconds: number) =>
    mergeInputs(keyboardAndMouse.read(dtSeconds), touch.read());
  const look = new THREE.Euler(0, 0, 0, "YXZ");

  /**
   * Puts you a few steps from the pet, facing it: in front of it if that's open. (Indoors it
   * faces out of the door, so you start outside the door, looking in.)
   */
  function goToPet() {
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
  function placeCamera() {
    look.set(player.pitch, player.yaw, 0);
    camera.position.set(player.x, player.y + PLAYER.eyeHeight + cameraLift(feel), player.z);
    camera.quaternion.setFromEuler(look);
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
        placeCamera();
        renderer.render(scene, camera);
        // For ?stats: what that frame cost (read now, before the next frame resets it).
        drawCalls = renderer.info.render.drawCalls;
        triangles = renderer.info.render.triangles;
        if (dt > 0) fps += (1 / dt - fps) * 0.05;
      });
    },

    react(kind) {
      pet.react(kind, elapsed);
    },

    update(state, currentWorld, frameSeconds, nowMs) {
      // A long gap would make animations jump; cap the step they see.
      const dt = Number.isFinite(frameSeconds) ? Math.min(frameSeconds, 0.1) : 0;
      elapsed += dt;
      latestWorld = currentWorld;
      sky.update(nowMs, ORIGIN, camera.position);
      scenery.setNight(nightness(nowMs, DEFAULT_TUNING));

      for (const object of currentWorld.objects) {
        const mesh = objectMeshes.get(object.id);
        if (!mesh) continue;
        toVector(object.position, mesh.position);
        standOn(object.position, objectFacing(object.id), mesh.quaternion);
      }
      // The boat's object is on the shore, where the pet gets in; the boat itself floats just
      // out from there, or rows round the lake while the pet's out in it.
      const lake = currentWorld.waters[0];
      const mooring = currentWorld.objects.find((o) => o.id === "boat")?.position;
      const boatMesh = objectMeshes.get("boat");
      const rowing =
        state.activity.kind === "performing" && state.activity.commitment.objectId === "boat";
      if (rowing) rowingSince ??= elapsed;
      else rowingSince = null;
      const boat =
        lake && mooring
          ? rowingSince !== null
            ? rowingBoat(lake, mooring, elapsed - rowingSince)
            : mooredBoat(lake, mooring)
          : null;
      if (boat && boatMesh) {
        // Afloat: the lake's surface is a little above the ground.
        raised(boat.position, 0.12, boatMesh.position);
        standOn(boat.position, boat.facing, boatMesh.quaternion);
        boatMesh.children
          .filter((child) => child.name === "oar")
          .forEach((oar, i) => {
            const side = i === 0 ? -1 : 1;
            if (rowing) {
              // Out over the water either side, sweeping together with each stroke.
              oar.rotation.set(Math.sin(elapsed * 2.2) * 0.5, 0, side * 1.15);
              oar.position.x = side * 0.7;
            } else {
              oar.rotation.set(Math.PI / 2, 0, 0);
              oar.position.x = side * 0.3;
            }
          });
      }
      // A thrown ball flies to where it lands (in an arc, with a couple of bounces) rather
      // than jumping there. Whoever threw it, every visitor sees it fly.
      const ballNow = currentWorld.objects.find((o) => o.id === "ball")?.position;
      if (ballNow) {
        if (ballAt && distanceBetween(ballNow, ballAt) > 0.5) {
          ballThrow = { from: ballAt, to: ballNow, startedAt: elapsed };
        }
        ballAt = ballNow;
      }
      const flying = ballThrow
        ? ballFlight(ballThrow.from, ballThrow.to, elapsed - ballThrow.startedAt)
        : null;
      if (!flying) ballThrow = null;
      const ballMesh = objectMeshes.get("ball");
      if (flying && ballMesh) {
        raised(flying.position, flying.height, ballMesh.position);
      }

      // Inside a building, the pet is drawn in there (on its bed, at the workbench) rather
      // than at the door, where the brain has it.
      const { activity } = state;
      const insideKind =
        activity.kind === "performing" && activity.commitment.objectId !== null
          ? activity.commitment.objectId
          : null;
      const building = insideKind ? buildings.find((b) => b.kind === insideKind) : undefined;
      const placement = building
        ? building.inside
        : boat && rowing
          ? // Sat in the boat, out on the water.
            { position: boat.position, lift: 0.3, facing: directionAt(boat.position, boat.facing) }
          : facingTheLake(state, currentWorld.waters, placePet(state, facing));
      // Turn the short way round towards where it's heading, eased.
      const up = frameAt(placement.position).up;
      const current = alongGround(placement.position, facing);
      const wanted = alongGround(placement.position, placement.facing);
      const angle = Math.atan2(dot(up, cross(current, wanted)), dot(current, wanted));
      turnBy.setFromAxisAngle(toVector(up, scratch), angle * (1 - Math.exp(-dt * 10)));
      const turned = toVector(current, new THREE.Vector3()).applyQuaternion(turnBy);
      facing = alongGround(placement.position, { x: turned.x, y: turned.y, z: turned.z });
      raised(placement.position, placement.lift, pet.group.position);
      orient(up, facing, pet.group.quaternion);
      petSpot = placement.position;
      petAt = state.position;
      petFacing = placement.facing;
      pet.animate(state, elapsed, dt);
      camp.update(state, placement.position, facing, elapsed);
      grass.update(
        placement.position,
        activity.kind === "moving",
        activity.kind === "performing" && activity.commitment.action.id === "hide",
        focus,
      );

      // A marker floats over the building the pet's in: walk in to see it curled up inside.
      scenery.setInside(building ? building.kind : null, elapsed);

      // While playing, the ball bounces around in front of the pet.
      if (
        ballMesh &&
        state.activity.kind === "performing" &&
        state.activity.commitment.objectId === "ball"
      ) {
        const bounce = Math.abs(Math.sin(elapsed * 6 + 1)) * 0.6;
        const inFront = scale(
          normalise({
            x: placement.position.x + facing.x * 0.8,
            y: placement.position.y + facing.y * 0.8,
            z: placement.position.z + facing.z * 0.8,
          }),
          currentWorld.radius,
        );
        raised(inFront, bounce, ballMesh.position);
      }

      // The birds circle the tree, and hop about when the pet comes to chat.
      const tree = objectMeshes.get("tree");
      const chatting =
        state.activity.kind === "performing" && state.activity.commitment.objectId === "tree";
      tree?.children
        .filter((child) => child.name === "bird")
        .forEach((bird, i) => {
          const angle = elapsed * (chatting ? 1.6 : 0.6) + i * Math.PI;
          const hop = chatting ? Math.abs(Math.sin(elapsed * 8 + i)) * 0.3 : 0;
          bird.position.set(Math.cos(angle) * 1.7, 3.1 + hop + i * 0.4, Math.sin(angle) * 1.7);
        });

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
