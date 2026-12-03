import { turnFromKeys } from "./joystick.ts";
import type { MoveInput } from "./movement.ts";

/** Radians of turn per pixel of mouse movement. */
const LOOK_SENSITIVITY = 0.0025;

export interface KeyAxes {
  readonly forward: number;
  readonly strafe: number;
  readonly lookHorizontal: number;
  readonly lookVertical: number;
  readonly run: boolean;
}

export interface DesktopControls {
  /**
   * This frame's input, for a frame lasting `dtSeconds` (the arrow keys turn at a steady
   * speed). Clears the one-off parts (a jump, mouse movement) once read.
   */
  read(dtSeconds: number): MoveInput;
  /**
   * The keys held right now, as axes from -1 to 1, for moving the bird's-eye view: WASD
   * (forward, strafe), the arrow keys (look left/right and up/down) and Shift.
   */
  axes(): KeyAxes;
  /** Lets go of the mouse and forgets held keys, e.g. when leaving walk mode. */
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
 * WASD to walk, Shift to run, Space to jump, and the arrow keys or the mouse to look. Click
 * the garden to grab the mouse (Pointer Lock, as in most first-person games; Esc lets go).
 * Dragging also looks around, for browsers that won't lock the pointer.
 */
export function createDesktopControls(
  canvas: HTMLElement,
  isActive: () => boolean,
): DesktopControls {
  const held = new Set<string>();
  let jumpPressed = false;
  let turnYaw = 0;
  let turnPitch = 0;
  let dragging = false;

  const locked = () => document.pointerLockElement === canvas;

  // Keys are tracked in both views (the bird's-eye view moves with them too); jumping and the
  // mouse only count while walking.
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (keysAreForSomethingElse() || !ALL_KEYS.includes(event.code)) return;
    // Space would otherwise "click" whichever HUD button has focus, and arrows could scroll.
    event.preventDefault();
    if (event.code === "Space" && !event.repeat && isActive()) jumpPressed = true;
    held.add(event.code);
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.code);
  });
  // Keys released while the window wasn't focused never send a keyup.
  window.addEventListener("blur", () => {
    held.clear();
  });

  // Touches are touch-controls.ts's job: a tap also fires "click", and a phone has no mouse
  // pointer to lock.
  let lastPointerWasTouch = false;
  canvas.addEventListener("pointerdown", (event) => {
    lastPointerWasTouch = event.pointerType === "touch";
    if (!lastPointerWasTouch && isActive() && !locked()) dragging = true;
  });
  canvas.addEventListener("click", () => {
    if (lastPointerWasTouch || !isActive() || locked()) return;
    // Returns a promise in newer browsers; a refusal is fine (dragging still works).
    void Promise.resolve(canvas.requestPointerLock()).catch(() => undefined);
  });
  window.addEventListener("pointerup", () => {
    dragging = false;
  });
  window.addEventListener("mousemove", (event) => {
    if (!isActive() || !(locked() || dragging)) return;
    // Moving the mouse right turns right, which is negative yaw in this convention.
    turnYaw -= event.movementX * LOOK_SENSITIVITY;
    turnPitch -= event.movementY * LOOK_SENSITIVITY;
  });

  const isHeld = (codes: readonly string[]) => codes.some((code) => held.has(code));
  const axis = (positive: readonly string[], negative: readonly string[]) =>
    (isHeld(positive) ? 1 : 0) - (isHeld(negative) ? 1 : 0);

  return {
    axes() {
      return {
        forward: axis(KEYS.forward, KEYS.back),
        strafe: axis(KEYS.right, KEYS.left),
        lookHorizontal: axis(KEYS.lookRight, KEYS.lookLeft),
        lookVertical: axis(KEYS.lookUp, KEYS.lookDown),
        run: isHeld(KEYS.run),
      };
    },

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
        turnYaw: turnYaw + keys.turnYaw,
        turnPitch: turnPitch + keys.turnPitch,
      };
      jumpPressed = false;
      turnYaw = 0;
      turnPitch = 0;
      return input;
    },

    release() {
      held.clear();
      dragging = false;
      if (locked()) document.exitPointerLock();
    },
  };
}
