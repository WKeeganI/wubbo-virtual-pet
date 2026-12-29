import {
  collisionOf,
  COLLISION_WINS,
  createPet,
  FIRST_EVOLUTION,
  FORMS,
  PATHS,
  type Form,
  type Looks,
} from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { element } from "../hud/element.ts";
import { createSoundControl } from "../audio/sound-control.ts";
import { previewPoses, previewNights } from "../sim/look-preview.ts";
import { turnStep } from "./gait.ts";
import { createPetMesh } from "./pet-mesh.ts";
import { createDaylight } from "./sky.ts";
import "./look-viewer.css";

const palette: Record<Form, string> = {
  tide: "#63cee4",
  bloom: "#9fd85a",
  sun: "#ffad41",
  frost: "#98b8ff",
  cloud: "#efa2c7",
  comet: "#ad94f1",
};

/** A local turntable for inspecting the same model the garden draws. */
export async function showLooks(root: HTMLElement, name: string) {
  const pet = createPet({ name });
  root.className = "look-viewer";
  root.setAttribute("aria-label", pet.name + "’s evolution preview");
  const header = element("header");
  header.append(
    element("small", undefined, "Local preview"),
    element("h1", undefined, pet.name + "’s evolution"),
  );
  const paths = element("nav");
  paths.setAttribute("aria-label", "Forms");
  const mix = element("label", undefined, "Mix with");
  const partnerSelect = element("select");
  partnerSelect.append(new Option("None", ""));
  for (const kind of FORMS) partnerSelect.append(new Option(PATHS[kind].name, kind));
  mix.append(partnerSelect);
  const lighting = element("label", undefined, "Light");
  const lightSelect = element("select");
  lightSelect.append(
    new Option("Studio", ""),
    new Option("Noon", "12"),
    new Option("Dusk", "19.5"),
    new Option("Night", "0"),
  );
  lighting.append(lightSelect);
  const settings = element("div", "look-settings");
  settings.append(mix, lighting);
  const stage = element("div", "turntable");
  const controls = element("section");
  const title = element("h2");
  const detail = element("p");
  const slider = element("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(FIRST_EVOLUTION);
  slider.value = slider.max;
  slider.setAttribute("aria-label", "Nights of growth");
  const steps = element("div", "stages");
  const hybridStep = element("button", undefined, "Hybrid");
  hybridStep.addEventListener("click", () => {
    slider.value = slider.max;
    draw();
  });
  for (const [night, text] of [
    [0, "Newborn"],
    [5, "Growing"],
    [FIRST_EVOLUTION, "Evolved"],
  ] as const) {
    const skip = element("button", undefined, text);
    skip.addEventListener("click", () => {
      slider.value = String(night);
      draw();
    });
    steps.append(skip);
  }
  steps.append(hybridStep);
  const tools = element("div", "preview-tools");
  const movement = element("div", "movement");
  const pause = element("button");
  const sound = createSoundControl();
  tools.append(element("small", "turn-hint", "Drag to turn"), movement, pause, sound.button);
  const expressions = element("div", "expressions");
  expressions.setAttribute("role", "group");
  expressions.setAttribute("aria-label", "Expressions");
  controls.append(title, detail, slider, steps, expressions);
  root.append(header, paths, settings, stage, tools, controls);
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.append(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.set(0, 1.45, 5);
  let focusHeight = 1.01;
  const light = new THREE.DirectionalLight();
  const ambient = new THREE.HemisphereLight();
  const rim = new THREE.DirectionalLight("#f1f6ff", 2.2);
  rim.position.set(2, 3, -3);
  const model = createPetMesh();
  scene.add(ambient, light, rim, model.group);
  const daylight = createDaylight(ambient, light);
  function setLighting() {
    const studio = lightSelect.value === "";
    rim.intensity = studio ? 2.2 : 0;
    root.classList.toggle("night", lightSelect.value === "0");
    if (studio) {
      ambient.color.set("#ffffff");
      ambient.groundColor.set("#d4b7d8");
      ambient.intensity = 1.64;
      light.color.set("#fff6e7");
      light.intensity = 2.1;
      light.position.set(-3, 5, 4);
      root.style.removeProperty("--sky");
    } else {
      const sky = new THREE.Color();
      daylight(Number(lightSelect.value), model.group.position, sky);
      root.style.setProperty("--sky", sky.getStyle());
    }
    dirty = true;
  }
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(2.27, 2.23, 0.31, 64).translate(0, -0.155, 0),
    new THREE.MeshStandardMaterial({ color: "#77d2e7", roughness: 0.55 }),
  );
  scene.add(water);
  let path: Form = "bloom";
  let partner: Form | undefined;
  let days: Looks[];
  function chooseRoutine() {
    for (const choice of partnerSelect.options) choice.disabled = choice.value === path;
    if (partnerSelect.value === path) partnerSelect.value = "";
    partner = FORMS.find((kind) => kind === partnerSelect.value);
    days = previewNights(path, partner);
    slider.max = String(days.length - 1);
    hybridStep.hidden = !partner;
  }
  chooseRoutine();
  partnerSelect.addEventListener("change", () => {
    chooseRoutine();
    slider.value = slider.max;
    draw();
  });
  let yaw = -0.24;
  let turn = 0;
  const samples = previewPoses(name);
  let sample = samples[0];
  let state = pet;
  let dirty = true;
  setLighting();
  lightSelect.addEventListener("change", setLighting);
  let poseChanged = true;
  let startWalk = true;
  let elapsed = 0;
  let paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function setPaused(value: boolean) {
    paused = value;
    if (paused) sound.stop();
    pause.textContent = paused ? "Play" : "Pause";
  }
  setPaused(paused);
  pause.addEventListener("click", () => {
    setPaused(!paused);
  });
  function draw() {
    const night = Number(slider.value);
    const looks = days[night];
    if (!looks) return;
    const info = PATHS[path];
    const feature = looks.features.length ? info.feature : "Growing";
    const stageName = feature.charAt(0).toUpperCase() + feature.slice(1);
    title.textContent =
      night === 0
        ? "Newborn"
        : (looks.form ? info.name + " form" : stageName) + " · Night " + String(night);
    detail.textContent =
      night === 0
        ? "Every path starts with the same little blob."
        : looks.form
          ? "After " + info.habit + ", " + pet.name + " grew " + info.result + "."
          : "A little more " + info.name + " each night from " + info.habit + ".";
    const hybrid = collisionOf(looks);
    if (partner && night > FIRST_EVOLUTION) {
      const second = PATHS[partner];
      const count = night - FIRST_EVOLUTION;
      title.textContent =
        (hybrid?.name ?? info.name + " + " + second.name) + " · Night " + String(night);
      detail.textContent = hybrid
        ? `${info.name} + ${second.name} · After ${second.habit}, ${pet.name} grew ${hybrid.result}.`
        : `${second.name} has led for ${String(count)} of the ${String(COLLISION_WINS)} days needed for a hybrid.`;
    }
    root.style.setProperty("--tint", palette[path]);
    root.style.setProperty("--second", palette[partner && hybrid ? partner : path]);
    for (const child of paths.children)
      child.setAttribute("aria-pressed", String(child.textContent === info.name));
    dirty = true;
    poseChanged = true;
    state = { ...(sample?.state ?? pet), looks };
    water.visible =
      state.activity.kind === "performing" && state.activity.commitment.action.id === "row";
    focusHeight = water.visible ? 0.55 : 1.01;
    camera.position.y = focusHeight + (water.visible ? 1.16 : 0.57);
    camera.lookAt(0, focusHeight, 0);
    fit();
    for (const button of [...movement.children, ...expressions.children]) {
      button.setAttribute("aria-pressed", String(button.textContent === sample?.label));
    }
  }
  for (const option of samples) {
    const button = element("button", undefined, option.label);
    button.addEventListener("click", () => {
      sound.stop();
      startWalk = option.state.activity.kind === "moving";
      sample = option;
      turn = 0;
      // When paused, show a recognisable moment of the selected reaction.
      elapsed = paused ? 0.8 : 0;
      model.react(option.reaction, 0);
      draw();
    });
    const moving =
      option.state.activity.kind === "moving" ||
      (option.state.activity.kind === "performing" &&
        option.state.activity.commitment.action.id === "row");
    (moving ? movement : expressions).append(button);
  }
  let previous = performance.now();
  function frame(now: number) {
    const dt = Math.max(0, Math.min((now - previous) / 1000, 0.1));
    previous = now;
    if (paused && !dirty) return;
    dirty = false;
    if (!paused) elapsed += dt;
    if (sample?.reaction && elapsed >= 3) {
      elapsed %= 3;
      model.react(sample.reaction, 0);
    }
    // A drag while paused only turns the model. Keep the frozen pose exactly as it was.
    if (!paused || poseChanged) {
      const walking = state.activity.kind === "moving";
      const delta = walking && !paused ? turnStep(0.88 * Math.sin(elapsed * 1.55) - turn, dt) : 0;
      turn += delta;
      // Switching coats while paused must not advance the feet.
      const step = paused ? (startWalk ? 0.18 : 0) : dt;
      const cue = model.animate(state, elapsed, walking ? step : paused ? 1 : dt, {
        metres: walking ? step : 0,
        turn: delta,
      });
      if (!paused && cue) sound.play(cue);
      startWalk = false;
    }
    poseChanged = false;
    model.group.rotation.y = yaw + turn;
    renderer.render(scene, camera);
  }
  for (const key of FORMS) {
    const button = element("button", undefined, PATHS[key].name);
    button.style.setProperty("--dot", palette[key]);
    button.addEventListener("click", () => {
      path = key;
      chooseRoutine();
      draw();
    });
    paths.append(button);
  }
  slider.addEventListener("input", draw);
  let lastX = 0;
  stage.addEventListener("pointerdown", (e) => {
    stage.setPointerCapture(e.pointerId);
    lastX = e.clientX;
  });
  stage.addEventListener("pointermove", (e) => {
    if (!stage.hasPointerCapture(e.pointerId)) return;
    yaw += (e.clientX - lastX) * 0.015;
    lastX = e.clientX;
    dirty = true;
  });
  function fit() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    // Leave room for the thought bubble above a fully grown pet mid-hop.
    const scale = water.visible ? Math.min(w / 4.82, h / 3.1) : Math.min(w / 3.03, h / 2.44);
    stage.style.setProperty("--ground", String(focusHeight * scale) + "px");
    camera.left = -w / (2 * scale);
    camera.right = -camera.left;
    camera.top = h / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
  }
  const resize = new ResizeObserver(() => {
    fit();
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    dirty = true;
  });
  resize.observe(stage);
  draw();
  await renderer.setAnimationLoop(frame);
}
