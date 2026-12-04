import {
  DEFAULT_TUNING,
  islandRadius,
  nightness,
  type PetState,
  type Vec2,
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
  type PlayerState,
} from "../player/movement.ts";
import { createIsland, createObjectMesh } from "./objects.ts";
import { createTouchControls } from "../player/touch-controls.ts";
import { obstaclesFor } from "./obstacles.ts";
import { createPetMesh } from "./pet-mesh.ts";
import { placePet } from "./placement.ts";
import { buildingsOf } from "./buildings.ts";
import { createScenery } from "./scenery.ts";
import { createTallGrass } from "./tall-grass.ts";
import { ballFlight, type Reaction } from "./reactions.ts";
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
  controls.maxDistance = 45;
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
  const focus = new THREE.Vector3();

  scene.add(createIsland(world));
  const scenery = createScenery(world);
  scene.add(scenery.group);
  const grass = createTallGrass(world);
  scene.add(grass.mesh);
  const buildings = buildingsOf(world);
  const objectMeshes = new Map<string, THREE.Group>();
  for (const object of world.objects) {
    const mesh = createObjectMesh(object);
    objectMeshes.set(object.id, mesh);
    scene.add(mesh);
  }

  const pet = createPetMesh();
  scene.add(pet.group);
  let facing: Vec2 = { x: 0, z: 1 };
  let yaw = 0;
  let elapsed = 0;
  /** Where the ball was last frame, and the throw it's flying through, if any. */
  let ballAt: Vec2 | null = null;
  let ballThrow: { from: Vec2; to: Vec2; startedAt: number } | null = null;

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
  let player: PlayerState = standingAt(0, 0, 0);
  /** The bob, landing dip and run-widening of the walking camera. */
  let feel: Feel = STILL;
  /** The camera's normal field of view, degrees. */
  const FOV = 45;
  let petSpot: Vec2 = { x: 0, z: 0 };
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
  const islandEdge = islandRadius(world);

  /** Starting a walk: a few steps from the pet, on the side you were watching from, facing it. */
  function startWalking() {
    const away = new THREE.Vector2(
      birdseye.position.x - petSpot.x,
      birdseye.position.z - petSpot.z,
    );
    if (away.lengthSq() < 1e-6) away.set(0, 1);
    away.normalize().multiplyScalar(6);
    let x = petSpot.x + away.x;
    let z = petSpot.z + away.y;
    const fromCentre = Math.hypot(x, z);
    const edge = islandEdge - 1;
    if (fromCentre > edge) {
      x = (x / fromCentre) * edge;
      z = (z / fromCentre) * edge;
    }
    player = { ...standingAt(x, z, yawTowards({ x, z }, petSpot)), pitch: -0.15 };
    feel = STILL;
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
      focus.set(
        view === "walk" ? player.x : controls.target.x,
        0,
        view === "walk" ? player.z : controls.target.z,
      );
      sky.update(nowMs, focus);
      scenery.setNight(nightness(nowMs, DEFAULT_TUNING));

      for (const object of currentWorld.objects) {
        objectMeshes.get(object.id)?.position.set(object.position.x, 0, object.position.z);
      }
      // A thrown ball flies to where it lands (in an arc, with a couple of bounces) rather
      // than jumping there. Whoever threw it, every visitor sees it fly.
      const ballNow = currentWorld.objects.find((o) => o.id === "ball")?.position;
      if (ballNow) {
        if (ballAt && Math.hypot(ballNow.x - ballAt.x, ballNow.z - ballAt.z) > 0.5) {
          ballThrow = { from: ballAt, to: ballNow, startedAt: elapsed };
        }
        ballAt = ballNow;
      }
      const flying = ballThrow
        ? ballFlight(ballThrow.from, ballThrow.to, elapsed - ballThrow.startedAt)
        : null;
      if (!flying) ballThrow = null;
      if (flying) {
        objectMeshes.get("ball")?.position.set(flying.position.x, flying.height, flying.position.z);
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
        ? { ...building.inside, facing: building.inside.facing }
        : placePet(state, facing);
      facing = placement.facing;
      const targetYaw = Math.atan2(facing.x, facing.z);
      // Turn the short way round, eased.
      const turn = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
      yaw += turn * (1 - Math.exp(-dt * 10));
      pet.group.position.set(placement.position.x, placement.lift, placement.position.z);
      petSpot = placement.position;
      pet.group.rotation.y = yaw;
      pet.animate(state, elapsed, dt);
      grass.update(
        placement.position,
        activity.kind === "moving",
        activity.kind === "performing" && activity.commitment.action.id === "hide",
        view === "walk" ? { x: player.x, z: player.z } : null,
      );

      // A marker floats over the building the pet's in, and from above the roof lifts away
      // so you can see it curled up inside.
      scenery.setInside(building ? building.kind : null, view === "birdseye", elapsed);

      // While playing, the ball bounces around in front of the pet.
      const ball = objectMeshes.get("ball");
      if (
        ball &&
        state.activity.kind === "performing" &&
        state.activity.commitment.objectId === "ball"
      ) {
        const bounce = Math.abs(Math.sin(elapsed * 6 + 1)) * 0.6;
        ball.position.set(
          placement.position.x + Math.sin(yaw) * 0.8,
          bounce,
          placement.position.z + Math.cos(yaw) * 0.8,
        );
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

      // If a camera ever ends up somewhere impossible (NaN), nothing can be drawn and every
      // later step keeps it there: put it back behind the pet instead.
      if (
        !Number.isFinite(birdseye.position.lengthSq()) ||
        !Number.isFinite(controls.target.lengthSq())
      ) {
        controls.target.set(placement.position.x, 0.6, placement.position.z);
        birdseye.position.copy(controls.target).add(CAMERA_OFFSET);
      }
      if (!Number.isFinite(player.x + player.y + player.z + player.yaw + player.pitch)) {
        startWalking();
      }

      // The keyboard in bird's-eye view: WASD slides the view (and stops following), the
      // left/right arrows swing it around, up/down raise and lower it.
      if (view === "birdseye") {
        const keys = keyboardAndMouse.axes();
        if (keys.forward !== 0 || keys.strafe !== 0) {
          following = false;
          const slid = panTarget(
            { x: controls.target.x, z: controls.target.z },
            { x: birdseye.position.x, z: birdseye.position.z },
            keys.forward,
            keys.strafe,
            PAN_SPEED * (keys.run ? 2 : 1),
            dt,
            islandEdge - 1,
          );
          const slide = new THREE.Vector3(
            slid.x - controls.target.x,
            0,
            slid.z - controls.target.z,
          );
          controls.target.add(slide);
          birdseye.position.add(slide);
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
      }

      // Keep the bird's-eye camera following the pet: move its target and it by the same step.
      if (following) {
        const follow = new THREE.Vector3(placement.position.x, 0.6, placement.position.z);
        const step = follow.sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 3));
        controls.target.add(step);
        birdseye.position.add(step);
      }

      // Walking: step the player, bumping into the objects and the pet.
      if (view === "walk") {
        const before = player;
        player = stepPlayer(player, walkControls.read(dt), dt, {
          edgeRadius: islandEdge,
          obstacles: obstaclesFor(currentWorld, placement.position),
        });
        feel = stepFeel(feel, before, player, dt);
      } else {
        // Drop anything that piled up while not walking.
        walkControls.read(0);
      }
    },
  };
}
