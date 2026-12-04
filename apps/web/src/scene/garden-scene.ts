import {
  between,
  cross,
  DEFAULT_TUNING,
  directionAt,
  dot,
  frameAt,
  HOME,
  nightness,
  normalise,
  scale,
  type Obstacle as PlanetObstacle,
  type PetState,
  type Point,
  type World,
} from "@wubbo/brain";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as THREE from "three/webgpu";
import { orbitByKeys, PAN_SPEED, panTarget } from "../player/birdseye.ts";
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
import { createObjectMesh, createPlanetGround } from "./objects.ts";
import { createTouchControls } from "../player/touch-controls.ts";
import { obstaclesFor } from "./obstacles.ts";
import { createPetMesh } from "./pet-mesh.ts";
import { alongGround, placePet } from "./placement.ts";
import { orient, standOn, toVector } from "./planet-frame.ts";
import { buildingsOf } from "./buildings.ts";
import { createScenery } from "./scenery.ts";
import { createTallGrass } from "./tall-grass.ts";
import { ballFlight, type Reaction } from "./reactions.ts";
import { overHorizon } from "./horizon.ts";
import { createSky } from "./sky.ts";

/** Watching from above (following the pet), or walking around in first person. */
export type View = "birdseye" | "walk";

export interface GardenScene {
  /** Which graphics API the renderer ended up using. */
  readonly backend: "WebGPU" | "WebGL 2";
  readonly view: View;
  /** Switches view, gliding the camera from one to the other. */
  setView(view: View): void;
  /** Whether the bird's-eye view is following the pet (WASD slides it away and stops that). */
  readonly following: boolean;
  /** Goes back to following the pet. */
  follow(): void;
  /** How hard the renderer is working: frames per second, draw calls and triangles. */
  stats(): { fps: number; drawCalls: number; triangles: number };
  /** Calls `onFrame` before drawing every frame, with seconds since the last frame. */
  start(onFrame: (dtSeconds: number) => void): void;
  /** The pet reacts to a visitor: fed, patted, or the ball thrown. */
  react(kind: Reaction): void;
  /** Moves everything to match the pet and world, and sets the sky for the pet's clock. */
  update(state: PetState, world: World, dtSeconds: number, nowMs: number): void;
}

/** Sets up the 3D garden: renderer, camera, lights, island, objects and the pet. */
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
  // Fog softens the far edge of the island and forest, so distant detail doesn't need drawing.
  scene.fog = new THREE.Fog("#bfe6f7", 45, 120);

  // A page loaded in a hidden tab can report a 0×0 container; 0/0 would make the camera NaN.
  const startAspect =
    container.clientHeight > 0 ? container.clientWidth / container.clientHeight : 4 / 3;
  /** The camera you see through. It takes its place from one of the two views below. */
  const camera = new THREE.PerspectiveCamera(45, startAspect, 0.1, 200);
  /**
   * The bird's-eye view: an invisible camera the orbit controls drive, which keeps
   * following the pet even while you're walking, so switching back is seamless.
   */
  const birdseye = new THREE.PerspectiveCamera(45, startAspect, 0.1, 200);
  /** Where the bird's-eye camera sits relative to what it's looking at. */
  // High and looking down, so the camera sees over the trees rather than through them.
  const CAMERA_OFFSET = new THREE.Vector3(0, 15, 11);
  birdseye.position.copy(CAMERA_OFFSET);
  camera.position.copy(CAMERA_OFFSET);

  // Orbit controls: drag to circle the pet, scroll to zoom, right-drag disabled.
  const controls = new OrbitControls(birdseye, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 5;
  // Far enough out to see the whole planet floating in space.
  controls.maxDistance = world.radius * 3;
  for (const each of [camera, birdseye]) {
    each.far = world.radius * 12;
    each.updateProjectionMatrix();
  }
  controls.target.set(0, 0.6, 0);
  // Don't let it tilt down so low that trees get between it and the pet.
  controls.maxPolarAngle = Math.PI * 0.32;

  const hemi = new THREE.HemisphereLight("#e8f6ff", "#6b8f4e", 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff4e0", 2.4);
  sun.position.set(12, 20, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // Shadows cover the area around what you're looking at (the light follows it), not the
  // whole island: sharper, and cheaper.
  const shadowSize = 20;
  sun.shadow.camera.left = -shadowSize;
  sun.shadow.camera.right = shadowSize;
  sun.shadow.camera.top = shadowSize;
  sun.shadow.camera.bottom = -shadowSize;
  scene.add(sun, sun.target);
  const sky = createSky(scene, hemi, sun);

  /*
   * The planet turns, not the camera. Whatever spot you're watching (or standing on) is kept
   * at the very top, with the planet's centre straight below it, so near you the ground is
   * flat, y is up and the ground is at y = 0: just like the old flat garden. The cameras, the
   * orbit controls, walking, the sky and the shadows all work as they always did; walking or
   * sliding the view rolls the planet under you.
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
  /** The planet point under a spot in the scene. */
  function toPlanet(v: THREE.Vector3): Point {
    const local = scratch
      .copy(v)
      .sub(planet.position)
      .applyQuaternion(inverse.copy(planet.quaternion).invert());
    return scale(normalise({ x: local.x, y: local.y, z: local.z }), world.radius);
  }

  const ground = createPlanetGround(world);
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
    // Grass isn't worth drawing from high above: it's a blur.
    ...grass.patches.map((p) => ({
      object: p.mesh,
      at: () => p.at,
      height: 1.3,
      reach: p.radius,
      maxDistance: 110,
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
    scenery.castShadows(cameraOnPlanet.length() - world.radius < 60);
  }

  /** Which way each object faces: a building's doormat faces out of its door, the rest south. */
  const objectFacing = (id: string) => buildings.find((b) => b.kind === id)?.facing ?? Math.PI;

  /** A planet point raised `lift` metres, in the planet's own coordinates. */
  function raised(p: Point, lift: number, out: THREE.Vector3): THREE.Vector3 {
    return toVector(p, out).addScaledVector(toVector(frameAt(p).up, scratch), lift);
  }
  const distanceBetween = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  /** The top of the planet in the scene: what you're looking at or standing on. */
  const ORIGIN = new THREE.Vector3(0, 0, 0);

  const pet = createPetMesh();
  planet.add(pet.group);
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
    for (const each of [camera, birdseye]) {
      each.aspect = width / height;
      each.updateProjectionMatrix();
    }
    renderer.setSize(width, height);
  };
  new ResizeObserver(fit).observe(container);

  // Walking. The player only moves in walk view; the camera glides between views.
  let view: View = "birdseye";
  let following = true;
  const orbitOffset = new THREE.Vector3();
  const orbitAngles = new THREE.Spherical();
  /** You, walking: always at the top of the planet (x and z are only this frame's step). */
  let player: PlayerState = standingAt(0, 0, 0);
  /** The bob, landing dip and run-widening of the walking camera. */
  let feel: Feel = STILL;
  /** The camera's normal field of view, degrees. */
  const FOV = 45;
  let petSpot: Point = focus;
  let lastDt = 0;
  const walking = () => view === "walk";
  const keyboardAndMouse = createDesktopControls(renderer.domElement, walking);
  const touch = createTouchControls(renderer.domElement, walking);
  /** Keyboard, mouse and touch together. */
  const walkControls = {
    read: (dtSeconds: number) => mergeInputs(keyboardAndMouse.read(dtSeconds), touch.read()),
    release: () => {
      keyboardAndMouse.release();
      touch.release();
    },
  };
  /** How long the camera takes to glide from one view to the other. */
  const GLIDE_SECONDS = 0.8;
  let glide = 1;
  const glideFrom = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  const eye = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  const look = new THREE.Euler(0, 0, 0, "YXZ");
  const centre = new THREE.Vector3();

  /** Turns a camera pose with the planet, so a jump of the planet doesn't jolt the view. */
  function turnPose(
    pose: { position: THREE.Vector3; quaternion: THREE.Quaternion },
    by: THREE.Quaternion,
  ) {
    centre.copy(planet.position);
    pose.position.sub(centre).applyQuaternion(by).add(centre);
    pose.quaternion.premultiply(by);
  }

  /** Starting a walk: a few steps from the pet, on the side you were watching from, facing it. */
  function startWalking() {
    const petInScene = toScene(petSpot);
    const away = new THREE.Vector2(
      birdseye.position.x - petInScene.x,
      birdseye.position.z - petInScene.z,
    );
    if (away.lengthSq() < 1e-6) away.set(0, 1);
    away.normalize().multiplyScalar(6);
    const start = toPlanet(new THREE.Vector3(petInScene.x + away.x, 0, petInScene.z + away.y));
    // The planet turns to put you on top: turn the view you're gliding from with it.
    turnPose(glideFrom, setFocus(start));
    const petNow = toScene(petSpot);
    player = {
      ...standingAt(0, 0, yawTowards({ x: 0, z: 0 }, { x: petNow.x, z: petNow.z })),
      pitch: -0.15,
    };
    feel = STILL;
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

  /** Sets the camera you see through from the active view, gliding after a switch. */
  function placeCamera(dt: number) {
    look.set(player.pitch, player.yaw, 0);
    eye.position.set(player.x, player.y + PLAYER.eyeHeight + cameraLift(feel), player.z);
    eye.quaternion.setFromEuler(look);
    const target =
      view === "walk" ? eye : { position: birdseye.position, quaternion: birdseye.quaternion };
    // Running widens the view a little (walk view only).
    const fov = view === "walk" ? FOV + viewWidening(feel) : FOV;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (glide < 1) {
      glide = Math.min(1, glide + dt / GLIDE_SECONDS);
      // Ease in and out, so the glide starts and ends gently.
      const t = glide * glide * (3 - 2 * glide);
      camera.position.lerpVectors(glideFrom.position, target.position, t);
      camera.quaternion.slerpQuaternions(glideFrom.quaternion, target.quaternion, t);
    } else {
      camera.position.copy(target.position);
      camera.quaternion.copy(target.quaternion);
    }
  }

  let fps = 60;
  let drawCalls = 0;
  let triangles = 0;

  // `isWebGPUBackend` exists on the backend at runtime but isn't in the type definitions.
  const backendInfo = renderer.backend as unknown as { isWebGPUBackend?: boolean };

  return {
    backend: backendInfo.isWebGPUBackend ? "WebGPU" : "WebGL 2",

    get view() {
      return view;
    },

    stats() {
      return { fps: Math.round(fps), drawCalls, triangles };
    },

    get following() {
      return following;
    },

    follow() {
      following = true;
    },

    setView(next) {
      if (next === view) return;
      glideFrom.position.copy(camera.position);
      glideFrom.quaternion.copy(camera.quaternion);
      glide = 0;
      view = next;
      if (view === "walk") {
        startWalking();
        controls.enabled = false;
      } else {
        walkControls.release();
        controls.enabled = true;
        following = true; // the view slides from where you were back to the pet
      }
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
        controls.update();
        placeCamera(lastDt);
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
      lastDt = dt;
      elapsed += dt;
      sky.update(nowMs, ORIGIN, camera.position);
      scenery.setNight(nightness(nowMs, DEFAULT_TUNING));
      // Fog hides what's far off; zoomed right out, it moves back so the whole planet shows.
      const fog = scene.fog;
      if (fog instanceof THREE.Fog) {
        const away = view === "walk" ? 0 : birdseye.position.distanceTo(controls.target);
        fog.near = 30 + away;
        fog.far = 80 + away * 1.6;
      }

      for (const object of currentWorld.objects) {
        const mesh = objectMeshes.get(object.id);
        if (!mesh) continue;
        toVector(object.position, mesh.position);
        standOn(object.position, objectFacing(object.id), mesh.quaternion);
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
      const placement = building ? building.inside : placePet(state, facing);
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
      pet.animate(state, elapsed, dt);
      grass.update(
        placement.position,
        activity.kind === "moving",
        activity.kind === "performing" && activity.commitment.action.id === "hide",
        view === "walk" ? focus : null,
      );

      // A marker floats over the building the pet's in, and from above the roof lifts away
      // so you can see it curled up inside.
      scenery.setInside(building ? building.kind : null, view === "birdseye", elapsed);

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

      // If anything ever ends up somewhere impossible (NaN), nothing can be drawn and every
      // later step keeps it there: put things back instead.
      if (
        !Number.isFinite(birdseye.position.lengthSq()) ||
        !Number.isFinite(controls.target.lengthSq())
      ) {
        controls.target.set(0, 0.6, 0);
        birdseye.position.copy(controls.target).add(CAMERA_OFFSET);
      }
      if (
        !Number.isFinite(planet.quaternion.lengthSq()) ||
        !Number.isFinite(focus.x + focus.y + focus.z)
      ) {
        planet.quaternion.identity();
        focus = petSpot;
        setFocus(petSpot);
      }
      if (!Number.isFinite(player.y + player.yaw + player.pitch)) startWalking();

      // The keyboard in bird's-eye view: WASD slides the view (and stops following), the
      // left/right arrows swing it around, up/down raise and lower it.
      if (view === "birdseye") {
        const keys = keyboardAndMouse.axes();
        if (keys.forward !== 0 || keys.strafe !== 0) {
          following = false;
          const slid = panTarget(
            { x: 0, z: 0 },
            { x: birdseye.position.x, z: birdseye.position.z },
            keys.forward,
            keys.strafe,
            PAN_SPEED * (keys.run ? 2 : 1),
            dt,
            Infinity,
          );
          // Sliding the view rolls the planet under it.
          setFocus(toPlanet(new THREE.Vector3(slid.x, 0, slid.z)));
        }
        if (keys.lookHorizontal !== 0 || keys.lookVertical !== 0) {
          orbitOffset.subVectors(birdseye.position, controls.target);
          orbitAngles.setFromVector3(orbitOffset);
          const moved = orbitByKeys(
            { radius: orbitAngles.radius, around: orbitAngles.theta },
            keys.lookHorizontal,
            keys.lookVertical,
            dt,
            { minRadius: controls.minDistance, maxRadius: controls.maxDistance },
          );
          orbitAngles.radius = moved.radius;
          orbitAngles.theta = moved.around;
          birdseye.position.copy(controls.target).add(orbitOffset.setFromSpherical(orbitAngles));
        }
        // Following the pet: the planet turns to bring it, smoothly, to the top.
        if (following) setFocus(between(focus, placement.position, 1 - Math.exp(-dt * 3)));
      }

      // Walking: step on the flat ground at the top, bumping into things, then roll the planet
      // so you're back on top. You can walk all the way round and come back.
      if (view === "walk") {
        const before = player;
        const stepped = stepPlayer(player, walkControls.read(dt), dt, {
          obstacles: flatObstacles(obstaclesFor(currentWorld, placement.position, focus)),
        });
        feel = stepFeel(feel, before, stepped, dt);
        if (stepped.x !== 0 || stepped.z !== 0) {
          setFocus(toPlanet(new THREE.Vector3(stepped.x, 0, stepped.z)));
        }
        player = { ...stepped, x: 0, z: 0 };
      } else {
        // Drop anything that piled up while not walking.
        walkControls.read(0);
      }

      cullBehindPlanet();
    },
  };
}
