import { STROKE_SECONDS } from "../scene/boat.ts";
import type { Mood } from "../scene/expressions.ts";
import type { Reaction } from "../scene/reactions.ts";
import type { Effect } from "./effects.ts";

/** A few steps away is full volume. Beyond the clearing the pet is silent. */
export function volumeAt(metres: number) {
  return Math.max(0, Math.min(1, (17 - metres) / 13)) ** 2;
}

/** Did this animation frame cross a cue? Never queue up missed sounds after a long frame. */
export function cueAt(
  t: number,
  dt: number,
  mood: Mood,
  action: string | null,
  footDown: boolean,
  reaction: Reaction | undefined,
  age: number,
): Effect | null {
  if (dt <= 0 || dt > 0.2) return null;
  // Round both frame boundaries alike. A beat exactly at 0.3s can otherwise fire twice
  // when the next frame works backwards to 0.29999999999999993.
  const micros = (seconds: number) => Math.round(seconds * 1e6);
  const crossed = (time: number, at: number) =>
    micros(time) >= micros(at) && micros(time - dt) < micros(at);
  const beat = (period: number, offset: number) => {
    const index = Math.round((t - offset) / period);
    return index >= 0 && crossed(t, offset + index * period);
  };
  if (mood === "sleeping") return beat((2 * Math.PI) / 1.2, 0.3) ? "snore" : null;
  if (reaction === "feed") return crossed(age, 0.56) || crossed(age, 1.04) ? "munch" : null;
  if (reaction) return crossed(age, 0.14) ? "chirp" : null;
  if (footDown) return "step";
  if (action === "row" && beat(STROKE_SECONDS, 0.08)) return "splash";
  if (action === "swim" && beat((2 * Math.PI) / 4.2, 0.6)) return "splash";
  if (action === "eat" && beat((2 * Math.PI) / 7, 0.3)) return "munch";
  if (mood === "happy" && (!action || action === "sit") && beat(18, 1.1)) return "chirp";
  return null;
}
