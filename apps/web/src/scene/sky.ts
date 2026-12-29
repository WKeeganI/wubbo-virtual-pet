import { DEFAULT_TUNING, hourOfDay, nightness, type Weather } from "@wubbo/brain";
import * as THREE from "three/webgpu";

/** How the world looks at one hour of the day. In between, colours and strengths blend. */
interface SkyKey {
  readonly hour: number;
  readonly sky: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  /** The sun by day, the moon by night: one light that changes colour. */
  readonly light: string;
  readonly lightIntensity: number;
}

// The hours roughly follow the brain's night (22:00–05:00, with dusk and dawn on either side).
const KEYS: readonly SkyKey[] = [
  {
    hour: 0,
    sky: "#0b1730",
    hemiSky: "#3a4a7a",
    hemiGround: "#1d2b22",
    hemiIntensity: 0.55,
    light: "#9fb6ff",
    lightIntensity: 0.55,
  },
  {
    hour: 4.5,
    sky: "#0d1a36",
    hemiSky: "#3a4a7a",
    hemiGround: "#1d2b22",
    hemiIntensity: 0.55,
    light: "#9fb6ff",
    lightIntensity: 0.55,
  },
  {
    hour: 6,
    sky: "#f3b48c",
    hemiSky: "#ffd9bd",
    hemiGround: "#5b7044",
    hemiIntensity: 1.1,
    light: "#ffb37a",
    lightIntensity: 1.4,
  },
  {
    hour: 8,
    sky: "#bfe6f7",
    hemiSky: "#e8f6ff",
    hemiGround: "#6b8f4e",
    hemiIntensity: 1.6,
    light: "#fff4e0",
    lightIntensity: 2.4,
  },
  {
    hour: 17,
    sky: "#bfe6f7",
    hemiSky: "#e8f6ff",
    hemiGround: "#6b8f4e",
    hemiIntensity: 1.6,
    light: "#fff4e0",
    lightIntensity: 2.4,
  },
  {
    hour: 19.5,
    sky: "#f2956a",
    hemiSky: "#ffc7a3",
    hemiGround: "#55693f",
    hemiIntensity: 1.1,
    light: "#ff9a5c",
    lightIntensity: 1.3,
  },
  {
    hour: 21.5,
    sky: "#1a2147",
    hemiSky: "#45508a",
    hemiGround: "#1d2b22",
    hemiIntensity: 0.6,
    light: "#9fb6ff",
    lightIntensity: 0.6,
  },
  {
    hour: 24,
    sky: "#0b1730",
    hemiSky: "#3a4a7a",
    hemiGround: "#1d2b22",
    hemiIntensity: 0.55,
    light: "#9fb6ff",
    lightIntensity: 0.55,
  },
];

const STAR_COUNT = 260;
const STAR_DISTANCE = 120;

export interface Sky {
  /**
   * Sets the sky, light and stars for the pet's clock (milliseconds since day 1, 00:00). The
   * light is placed relative to `focus` (what the camera is looking at), so its shadows
   * cover the area being watched rather than the whole island at low detail.
   */
  update(nowMs: number, focus: THREE.Vector3, eye?: THREE.Vector3, weather?: Weather): void;
}

/** How far off the sun and moon are drawn: inside the walking camera's reach. */
const SKY_DISTANCE = 130;
/** A stormy sky: the colour the sky (and fog) greys towards under heavy cloud. */
const STORM_GREY = "#8c97a3";

/** The two keys either side of an hour, and how far between them it is (0 to 1). */
function keysAround(hour: number): { from: SkyKey; to: SkyKey; t: number } {
  for (let i = 1; i < KEYS.length; i++) {
    const to = KEYS[i];
    const from = KEYS[i - 1];
    if (to && from && hour <= to.hour) {
      return { from, to, t: (hour - from.hour) / (to.hour - from.hour) };
    }
  }
  // Unreachable: the last key is at 24 and `hourOfDay` is always below it.
  const last = KEYS[KEYS.length - 1] ?? KEYS[0];
  if (!last) throw new Error("No sky keys");
  return { from: last, to: last, t: 0 };
}

/**
 * Day and night for the garden, driven by the pet's clock: the sky and fog colour, a light
 * that is the sun by day (rising in the east, setting in the west) and a cool moonlight by
 * night, and stars that come out after dusk. Shadows follow the light.
 */
export function createSky(
  scene: THREE.Scene,
  hemi: THREE.HemisphereLight,
  light: THREE.DirectionalLight,
): Sky {
  const background = new THREE.Color();
  scene.background = background;
  const fog = scene.fog instanceof THREE.Fog ? scene.fog : new THREE.Fog("#bfe6f7", 35, 80);
  scene.fog = fog;

  // Stars: small unlit spheres scattered over the upper half of a big dome. (Instanced, so
  // they're one draw call; spheres rather than points because WebGPU draws points 1px wide.)
  const starMaterial = new THREE.MeshBasicMaterial({ color: "#fffbe8", transparent: true });
  starMaterial.fog = false;
  const stars = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.35, 0),
    starMaterial,
    STAR_COUNT,
  );
  const placement = new THREE.Object3D();
  // A fixed pattern (a simple seeded sequence), so the sky is the same on every visit.
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < STAR_COUNT; i++) {
    const angle = random() * Math.PI * 2;
    // Low in the sky, where the camera (looking down at the garden) can see them.
    const height = 0.04 + random() * 0.45;
    const across = Math.sqrt(1 - height * height);
    placement.position.set(
      Math.cos(angle) * across * STAR_DISTANCE,
      height * STAR_DISTANCE,
      Math.sin(angle) * across * STAR_DISTANCE,
    );
    placement.scale.setScalar(0.5 + random());
    placement.updateMatrix();
    stars.setMatrixAt(i, placement.matrix);
  }
  stars.frustumCulled = false;
  scene.add(stars);

  // The sun and the moon: unlit discs (they're the light), far off along the light's
  // direction, never fogged. The light is placed by the hour (below), so they cross the sky
  // with the pet's clock.
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(6, 20, 14),
    new THREE.MeshBasicMaterial({ color: "#fff3c4", fog: false }),
  );
  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(4, 20, 14),
    new THREE.MeshBasicMaterial({ color: "#e8eefc", fog: false, transparent: true }),
  );
  sunDisc.frustumCulled = false;
  moonDisc.frustumCulled = false;
  scene.add(sunDisc, moonDisc);
  const toLight = new THREE.Vector3();
  const daylight = createDaylight(hemi, light);

  return {
    update(nowMs, focus, eye, weather) {
      const clouds = weather?.clouds ?? 0;
      daylight(hourOfDay(nowMs), focus, background, clouds);
      fog.color.copy(background);

      // The sun by day, the moon by night, out along the light's direction from the eye.
      toLight.copy(light.position).sub(light.target.position).normalize();
      const from3 = eye ?? focus;
      sunDisc.position.copy(from3).addScaledVector(toLight, SKY_DISTANCE);
      moonDisc.position.copy(from3).addScaledVector(toLight, SKY_DISTANCE);
      const night = nightness(nowMs, DEFAULT_TUNING);
      sunDisc.visible = night < 0.6 && clouds < 0.9;
      moonDisc.visible = night > 0.4 && clouds < 0.9;
      starMaterial.opacity = night;
      stars.visible = night > 0.01;
      // The stars stay round the camera, however far out it's zoomed.
      if (eye) stars.position.copy(eye);
    },
  };
}

/** The same sunlight and sky bounce in the garden and on the local turntable. */
export function createDaylight(hemi: THREE.HemisphereLight, light: THREE.DirectionalLight) {
  const grey = new THREE.Color(STORM_GREY);

  const from = new THREE.Color();
  const to = new THREE.Color();
  const blend = (a: string, b: string, t: number, into: THREE.Color) =>
    into.lerpColors(from.set(a), to.set(b), t);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  return (hour: number, focus: THREE.Vector3, background: THREE.Color, clouds = 0) => {
    const { from: a, to: b, t } = keysAround(hour);
    blend(a.sky, b.sky, t, background);
    blend(a.hemiSky, b.hemiSky, t, hemi.color);
    blend(a.hemiGround, b.hemiGround, t, hemi.groundColor);
    hemi.intensity = lerp(a.hemiIntensity, b.hemiIntensity, t);
    blend(a.light, b.light, t, light.color);
    light.intensity = lerp(a.lightIntensity, b.lightIntensity, t);

    // The sun crosses the sky from 06:00 (east) to 18:00 (west); the moon takes the other
    // half of the circle. Either way the light stays above the garden so shadows work.
    const angle = ((hour - 6) / 24) * Math.PI * 2;
    const height = Math.abs(Math.sin(angle));
    light.position.set(focus.x + Math.cos(angle) * 22, 6 + height * 18, focus.z + 8);
    light.target.position.set(focus.x, 0, focus.z);

    // Cloud greys the sky and dims the light (and the fog follows the sky's colour).
    background.lerp(grey, clouds * 0.55);
    light.intensity *= 1 - clouds * 0.5;
    hemi.intensity *= 1 - clouds * 0.25;
  };
}
