import { asleep, DEFAULT_TUNING, type PetState, type Today } from "@wubbo/brain";
import type { Reaction } from "./reactions.ts";

export type Mood =
  | "calm"
  | "happy"
  | "curious"
  | "hungry"
  | "tired"
  | "sleeping"
  | "surprised"
  | "content"
  | "eating";

/** Compare successive snapshots. Joining halfway through the day shouldn't replay old discoveries. */
export function discovered(previous: Today | undefined, today: Today): boolean {
  if (!previous) return false;
  const sameDay = previous.startedMs === today.startedMs;
  return (
    today.firsts.length > (sameDay ? previous.firsts.length : 0) ||
    today.spotted.length > (sameDay ? previous.spotted.length : 0)
  );
}

export function moodOf(state: PetState, reaction?: Reaction, age = 0): Mood {
  const { activity, needs } = state;
  const action = activity.kind === "performing" ? activity.commitment.action.id : null;
  // A snack or pat wakes a napper. The next server tick may still be on its way.
  const sleep = asleep(state);
  if (sleep === "night" || (sleep === "nap" && (!reaction || reaction === "discover")))
    return "sleeping";
  if (reaction === "pat") return "content";
  if (reaction === "feed") return age < 0.5 ? "curious" : age < 1.5 ? "eating" : "happy";
  if (reaction === "throw") return "happy";
  if (reaction === "discover") return "surprised";
  if (action === "eat") return "eating";
  if (needs.energy <= DEFAULT_TUNING.lowNeed && needs.energy <= needs.hunger) return "tired";
  if (needs.hunger <= DEFAULT_TUNING.lowNeed) return "hungry";
  if (action === "play" || action === "chat" || action === "sandcastle") return "happy";
  if (activity.kind !== "idle" && activity.commitment.action.tags.includes("explore"))
    return "curious";
  if (needs.fun >= 75 && needs.social >= 60) return "happy";
  return "calm";
}

/** A smooth pulse, zero outside the window and one at its centre. */
function pulse(t: number, centre: number, radius: number) {
  const x = Math.min(1, Math.abs(t - centre) / radius);
  return 0.5 + 0.5 * Math.cos(Math.PI * x);
}

/** Seconds on the animation clock. All forms share the same facial movements. */
export function expressionAt(mood: Mood, t: number) {
  const cycle = t % 11;
  const blink = Math.max(
    pulse(cycle, 2.7, 0.11),
    pulse(cycle, 6.6, 0.1),
    pulse(cycle, 6.9, 0.095),
    pulse(cycle, 10.3, 0.1),
  );
  const yawn = mood === "tired" ? pulse(t % 8, 1.8, 1.3) : 0;
  const glance = mood === "curious" ? Math.tanh(Math.sin(t * 1.5) * 3) : 0;
  const rumble = mood === "hungry" ? pulse(t % 5, 1.1, 0.5) * Math.sin(39 * t) : 0;
  const pleased = mood === "content";
  const resting = mood === "sleeping";
  const wide = mood === "surprised";
  const happy = mood === "happy";
  const chewing = mood === "eating";
  return {
    blink: resting || pleased ? 1 : wide ? 0 : Math.max(blink, yawn),
    eyeSize: wide ? 1.3 : mood === "curious" ? 1.12 : 1,
    eyelids: mood === "tired" ? 0.48 : 1,
    glance,
    yawn,
    rumble,
    roll: pleased ? 0.15 : -glance * 0.13 + rumble * 0.045,
    lean: mood === "tired" ? 0.11 - yawn * 0.32 : pleased ? -0.1 : 0,
    blush: happy ? 0.55 : pleased ? 1 : 0,
    mouthOpen: wide ? 0.82 : chewing ? 0.45 + 0.32 * Math.sin(t * 14) : yawn,
    smile: happy || pleased ? 1 : mood === "hungry" ? -0.8 : resting ? 0.45 : 0.55,
    // A little skip on the spot, with a crouch before takeoff and a soft landing.
    skip: happy ? pulse(t % 6, 1.25, 0.31) : 0,
    crouch: happy ? pulse(t % 6, 0.93, 0.14) + pulse(t % 6, 1.56, 0.16) : 0,
  };
}

export function sleepLetter(index: number, t: number) {
  const phase = ((t + index * 1.1) % 3.3) / 3.3;
  return {
    x: 0.4 + 0.34 * phase + 0.045 * Math.sin(phase * 2 * Math.PI),
    y: 1.06 + 0.52 * phase,
    size: 0.09 + 0.09 * phase,
    opacity: Math.min(1, phase * 6, (1 - phase) * 4),
  };
}
