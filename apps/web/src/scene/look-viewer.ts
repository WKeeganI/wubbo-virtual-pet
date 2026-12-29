import { createPet, FIRST_EVOLUTION, FORMS, PATHS, type Form } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { element } from "../hud/element.ts";
import { previewExpressions, previewNights } from "../sim/look-preview.ts";
import { createPetMesh } from "./pet-mesh.ts";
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
  const tools = element("div", "preview-tools");
  const pause = element("button");
  tools.append(element("small", "turn-hint", "Drag to turn"), pause);
  const expressions = element("div", "expressions");
  expressions.setAttribute("role", "group");
  expressions.setAttribute("aria-label", "Expressions");
  controls.append(title, detail, slider, steps, expressions);
  root.append(header, paths, stage, tools, controls);
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.append(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.set(0, 1.45, 5);
  const focusHeight = 0.88;
  camera.lookAt(0, focusHeight, 0);
  const light = new THREE.DirectionalLight("#fff6e7", 2.1);
  light.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight("#f1f6ff", 2.2);
  rim.position.set(2, 3, -3);
  const model = createPetMesh();
  scene.add(new THREE.HemisphereLight("#ffffff", "#d4b7d8", 1.64), light, rim, model.group);
  let path: Form = "bloom";
  let days = previewNights(path);
  let yaw = -0.24;
  const samples = previewExpressions(name);
  let sample = samples[0];
  let state = pet;
  let dirty = true;
  let poseChanged = true;
  let elapsed = 0;
  let paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function setPaused(value: boolean) {
    paused = value;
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
    root.style.setProperty("--tint", palette[path]);
    for (const child of paths.children)
      child.setAttribute("aria-pressed", String(child.textContent === info.name));
    dirty = true;
    poseChanged = true;
    state = { ...(sample?.state ?? pet), looks };
    for (const button of expressions.children) {
      button.setAttribute("aria-pressed", String(button.textContent === sample?.label));
    }
  }
  for (const option of samples) {
    const button = element("button", undefined, option.label);
    button.addEventListener("click", () => {
      sample = option;
      // When paused, show a recognisable moment of the selected reaction.
      elapsed = paused ? 0.8 : 0;
      model.react(option.reaction, 0);
      draw();
    });
    expressions.append(button);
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
    if (!paused || poseChanged) model.animate(state, elapsed, paused ? 1 : dt);
    poseChanged = false;
    model.group.rotation.y = yaw;
    renderer.render(scene, camera);
  }
  for (const key of FORMS) {
    const button = element("button", undefined, PATHS[key].name);
    button.style.setProperty("--dot", palette[key]);
    button.addEventListener("click", () => {
      path = key;
      days = previewNights(key);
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
  const resize = new ResizeObserver(() => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(w / 2.82, h / 2.24);
    stage.style.setProperty("--ground", String(focusHeight * scale) + "px");
    camera.left = -w / (2 * scale);
    camera.right = -camera.left;
    camera.top = h / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    dirty = true;
  });
  resize.observe(stage);
  draw();
  await renderer.setAnimationLoop(frame);
}
