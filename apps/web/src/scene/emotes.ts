import * as THREE from "three/webgpu";
import type { Mood } from "./expressions.ts";
import { REACTION_SECONDS, type Reaction } from "./reactions.ts";

type Icon = "apple" | "moon" | "question" | "sparkles" | "surprise";

/** Pop in, hover briefly, then drift up and fade. All distances are in the rider's frame. */
function bubble(icon: Icon, age: number, duration: number) {
  if (age <= 0 || age >= duration) return null;
  const progress = age / duration;
  const enter = Math.min(1, age / 0.24);
  const leave = Math.max(0, (progress - 0.74) / 0.26);
  return {
    icon,
    size: 0.59 * (0.75 + 0.25 * enter + 0.15 * Math.sin(Math.PI * enter)),
    height: 1.35 + 0.07 * enter + 0.024 * Math.sin(progress * 2 * Math.PI) + 0.1 * leave,
    opacity: Math.min(1, age / 0.1) * (1 - leave),
  };
}

/** Reactions take priority. Otherwise match an occasional rumble, yawn, glance or happy skip. */
export function emoteAt(mood: Mood, t: number, reaction?: Reaction, age = 0) {
  if (mood === "sleeping") return null;
  if (reaction === "discover") return bubble("surprise", age, REACTION_SECONDS.discover);
  if (reaction === "throw") return bubble("sparkles", age, REACTION_SECONDS.throw);
  if (reaction) return null; // Pats already have hearts, and a falling snack needs a clear view.
  switch (mood) {
    case "hungry":
      return bubble("apple", (t % 15) - 0.35, 1.85);
    case "tired":
      return bubble("moon", (t % 16) - 0.45, 2.55);
    case "curious":
      return bubble("question", (t % 18) - 0.35, 1.65);
    case "happy":
      return bubble("sparkles", (t % 18) - 0.65, 1.45);
    default:
      return null;
  }
}

/** Draw at a fixed resolution so the same little illustrations work on every platform. */
function drawBubble(ctx: CanvasRenderingContext2D, icon: Icon) {
  ctx.clearRect(0, 0, 128, 128);
  const ink = "#293952";
  const paper = "#fffdf3";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  function fill(path: string, colour: string) {
    ctx.fillStyle = colour;
    ctx.fill(new Path2D(path));
  }
  function circle(x: number, y: number, r: number, colour: string) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Two little puffs lead from the pet to the thought.
  for (const [x, y, r] of [
    [70, 57, 55],
    [25, 102, 12],
    [8, 119, 6],
  ] as const) {
    circle(x, y, r, ink);
    circle(x, y, r - (r > 12 ? 5 : 3), paper);
  }
  switch (icon) {
    case "apple":
      fill("M69 48 Q69 32 57 26 L65 22 Q76 32 75 48Z", "#784330");
      fill("M72 38 Q73 19 97 20 Q94 40 72 38Z", "#46994c");
      fill("M70 43 C34 26 32 70 52 87 Q59 93 70 89 Q81 93 88 87 C108 70 106 26 70 43Z", "#ee4553");
      circle(55, 54, 5, "#ffb9ab");
      break;
    case "moon":
      fill("M76 23 A34 34 0 1 0 103 69 A30 30 0 0 1 76 23Z", "#7462ca");
      fill("M91 26 Q93 40 105 41 Q93 43 91 56 Q89 43 77 41 Q89 40 91 26Z", "#f6ad20");
      break;
    case "question":
      ctx.strokeStyle = "#197e96";
      ctx.lineWidth = 14;
      ctx.stroke(new Path2D("M51 42 C52 16 100 22 89 46 C85 56 70 53 70 67"));
      circle(70, 86, 8, ctx.strokeStyle);
      break;
    case "surprise":
      fill("M62 63 L58 34 C56 15 84 15 82 34 L78 63 Q70 71 62 63Z", "#e74841");
      circle(70, 84, 10, "#e74841");
      break;
    case "sparkles":
      fill("M61 23 Q65 55 87 58 Q65 62 61 93 Q57 62 30 58 Q57 54 61 23Z", "#f5a51e");
      fill("M91 18 Q93 34 106 36 Q93 38 91 52 Q89 38 76 36 Q89 34 91 18Z", "#f76c58");
      circle(91, 76, 6, "#f5a51e");
      break;
  }
}

/** A sprite faces the viewer even when the pet turns. Repaint only when the icon changes. */
export function createEmote(rider: THREE.Group) {
  const ctx =
    typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (ctx) ctx.canvas.width = ctx.canvas.height = 128;
  const map = ctx ? new THREE.CanvasTexture(ctx.canvas) : null;
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
  sprite.name = "thought";
  sprite.visible = false;
  rider.add(sprite);
  let previous: Icon | undefined;
  return (pose: ReturnType<typeof emoteAt>, lift: number) => {
    sprite.visible = pose !== null;
    if (!pose) return;
    if (ctx && map && previous !== pose.icon) {
      drawBubble(ctx, pose.icon);
      map.needsUpdate = true;
      previous = pose.icon;
    }
    sprite.position.y = pose.height + lift;
    sprite.scale.setScalar(pose.size);
    // Offset in the viewer's frame, clear of ears, crowns and wings on either side.
    sprite.center.x = 0.5 - 0.93 / pose.size;
    sprite.material.opacity = pose.opacity;
  };
}
