import { isTap, joystickVector } from "./joystick.ts";
import type { MoveInput } from "./movement.ts";

/** How far (pixels) a thumb has to slide for a full push. */
const REACH = 60;
/** Radians of turn per pixel dragged on the look side. */
const LOOK_SENSITIVITY = 0.005;

export interface TouchControls {
  /** This frame's input. Clears the one-off parts (a jump, the look drag) once read. */
  read(): MoveInput;
  /** Forgets any touches in progress, e.g. when leaving walk mode. */
  release(): void;
}

/** A thumb on the screen: where and when it started, and where it is now. */
interface Thumb {
  readonly id: number;
  readonly startX: number;
  readonly startY: number;
  readonly startMs: number;
  lastX: number;
  lastY: number;
}

/** Whether this device has a touch screen as its main pointer (a phone or tablet). */
export function isTouchDevice(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

/**
 * Walking on a touch screen, with nothing drawn on top of the garden:
 * - slide a thumb on the left half to walk that way (further runs),
 * - drag on the right half to look around,
 * - tap anywhere to jump.
 * Uses Pointer Events, which cover touch as well as mice; only touches are handled here
 * (desktop-controls.ts has the mouse and keyboard).
 */
export function createTouchControls(canvas: HTMLElement, isActive: () => boolean): TouchControls {
  let mover: Thumb | null = null;
  let looker: Thumb | null = null;
  let jumpPressed = false;
  let turnYaw = 0;
  let turnPitch = 0;

  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || !isActive()) return;
    const thumb: Thumb = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startMs: event.timeStamp,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    const onLeft = event.clientX < window.innerWidth / 2;
    if (onLeft && !mover) mover = thumb;
    else if (!onLeft && !looker) looker = thumb;
    else return;
    // Keep receiving this thumb's moves even if it slides off the canvas. (It throws if the
    // browser already considers the touch over; the controls still work without it.)
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    if (looker?.id === event.pointerId) {
      turnYaw -= (event.clientX - looker.lastX) * LOOK_SENSITIVITY;
      turnPitch -= (event.clientY - looker.lastY) * LOOK_SENSITIVITY;
      looker.lastX = event.clientX;
      looker.lastY = event.clientY;
    } else if (mover?.id === event.pointerId) {
      mover.lastX = event.clientX;
      mover.lastY = event.clientY;
    }
  });

  const lift = (event: PointerEvent, cancelled: boolean) => {
    const thumb =
      mover?.id === event.pointerId ? mover : looker?.id === event.pointerId ? looker : null;
    if (!thumb) return;
    const moved = Math.hypot(event.clientX - thumb.startX, event.clientY - thumb.startY);
    if (!cancelled && isTap(event.timeStamp - thumb.startMs, moved)) jumpPressed = true;
    if (thumb === mover) mover = null;
    else looker = null;
  };
  canvas.addEventListener("pointerup", (event) => {
    lift(event, false);
  });
  canvas.addEventListener("pointercancel", (event) => {
    lift(event, true);
  });

  return {
    read() {
      const walk = mover
        ? joystickVector(mover.lastX - mover.startX, mover.lastY - mover.startY, REACH)
        : { forward: 0, strafe: 0, run: false };
      // Flying, and climbing or sinking, come from buttons on screen (the HUD's), not touches.
      const input: MoveInput = {
        ...walk,
        jump: jumpPressed,
        fly: false,
        rise: 0,
        turnYaw,
        turnPitch,
      };
      jumpPressed = false;
      turnYaw = 0;
      turnPitch = 0;
      return input;
    },

    release() {
      mover = null;
      looker = null;
      jumpPressed = false;
    },
  };
}
