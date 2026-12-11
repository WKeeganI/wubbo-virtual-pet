import { turnFromKeys } from "./joystick.ts";
import type { MoveInput } from "./movement.ts";

/** Radians of turn per pixel of mouse movement. */
const LOOK_SENSITIVITY = 0.0025;

export interface DesktopControls {
  /**
   * This frame's input, for a frame lasting `dtSeconds` (the arrow keys turn at a steady
   * speed). Clears the one-off parts (a jump, mouse movement) once read.
   */
  read(dtSeconds: number): MoveInput;
  /** Stops looking and forgets held keys, e.g. when leaving walk mode. */
  release(): void;
}

/** Keys that mean something in walk mode (`event.code`, so it works on any keyboard layout). */
const KEYS = {
  forward: ["KeyW"],
  back: ["KeyS"],
  left: ["KeyA"],
  right: ["KeyD"],
  run: ["ShiftLeft", "ShiftRight"],
  jump: ["Space"],
  fly: ["KeyG"],
  sink: ["KeyQ", "KeyC"],
  lookLeft: ["ArrowLeft"],
  lookRight: ["ArrowRight"],
  lookUp: ["ArrowUp"],
  lookDown: ["ArrowDown"],
} as const;
const ALL_KEYS: readonly string[] = Object.values(KEYS).flat();

/** Typing in a field or reading a dialog shouldn't walk you around. */
function keysAreForSomethingElse(): boolean {
  const focused = document.activeElement;
  return (
    focused instanceof HTMLInputElement ||
    focused instanceof HTMLTextAreaElement ||
    document.querySelector("dialog[open]") !== null
  );
}

/**
 * WASD to walk, Shift to run, Space to jump, G to fly (then Space to climb, Q or C to sink),
 * and the arrow keys or the mouse to look: hold the right button (as in many RPGs) or drag
 * with the left, for trackpads. The cursor stays free the rest of the time, so the HUD is
 * always a click away. No Pointer Lock: browsers flash a "Press Esc" bar each time it locks.
 */
export function createDesktopControls(
  canvas: HTMLElement,
  isActive: () => boolean,
): DesktopControls {
  const held = new Set<string>();
  let jumpPressed = false;
  let flyPressed = false;
  let turnYaw = 0;
  let turnPitch = 0;
  let dragging = false;

  // Keys are tracked in both views (the bird's-eye view moves with them too); jumping and the
  // mouse only count while walking.
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (keysAreForSomethingElse() || !ALL_KEYS.includes(event.code)) return;
    // Space would otherwise "click" whichever HUD button has focus, and arrows could scroll.
    event.preventDefault();
    if (event.code === "Space" && !event.repeat && isActive()) jumpPressed = true;
    if (event.code === "KeyG" && !event.repeat && isActive()) flyPressed = true;
    held.add(event.code);
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.code);
  });
  // Keys released while the window wasn't focused never send a keyup.
  window.addEventListener("blur", () => {
    held.clear();
  });

  // Touches are touch-controls.ts's job.
  canvas.addEventListener("pointerdown", (event) => {
    // The left button (0) drags, the right (2) is held to look.
    if (event.pointerType === "touch" || !isActive() || (event.button !== 0 && event.button !== 2))
      return;
    dragging = true;
    // Keeps the moves coming even if the cursor slides off the canvas onto the HUD.
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("looking");
  });
  // The right button looks around, so no browser menu.
  canvas.addEventListener("contextmenu", (event) => {
    if (isActive()) event.preventDefault();
  });
  const stopLooking = () => {
    dragging = false;
    canvas.classList.remove("looking");
  };
  window.addEventListener("pointerup", stopLooking);
  window.addEventListener("pointercancel", stopLooking);
  window.addEventListener("mousemove", (event) => {
    if (!isActive() || !dragging) return;
    // Moving the mouse right turns right, which is negative yaw in this convention.
    turnYaw -= event.movementX * LOOK_SENSITIVITY;
    turnPitch -= event.movementY * LOOK_SENSITIVITY;
  });

  const isHeld = (codes: readonly string[]) => codes.some((code) => held.has(code));
  const axis = (positive: readonly string[], negative: readonly string[]) =>
    (isHeld(positive) ? 1 : 0) - (isHeld(negative) ? 1 : 0);

  return {
    read(dtSeconds) {
      const keys = turnFromKeys(
        axis(KEYS.lookRight, KEYS.lookLeft),
        axis(KEYS.lookUp, KEYS.lookDown),
        dtSeconds,
      );
      const input: MoveInput = {
        forward: axis(KEYS.forward, KEYS.back),
        strafe: axis(KEYS.right, KEYS.left),
        run: isHeld(KEYS.run),
        jump: jumpPressed,
        fly: flyPressed,
        // Space climbs and Q or C sinks (they only count while flying).
        rise: axis(KEYS.jump, KEYS.sink),
        turnYaw: turnYaw + keys.turnYaw,
        turnPitch: turnPitch + keys.turnPitch,
      };
      jumpPressed = false;
      flyPressed = false;
      turnYaw = 0;
      turnPitch = 0;
      return input;
    },

    release() {
      held.clear();
      stopLooking();
    },
  };
}
