import { between, distance, type Point } from "@wubbo/brain";

/*
 * How the pet reacts to visitors and discoveries: plain functions of how long ago
 * it happened, so they're easy to test and the 3D code just follows the numbers.
 *
 * - feed: a snack drops in front of it and it munches it up, then a happy hop.
 * - pat: it squishes down under the hand, wobbles back, blushes, and hearts float up.
 * - throw: it bounces with excitement as the ball flies off.
 */

export type Reaction = "feed" | "pat" | "throw" | "discover";

/** How long each reaction lasts, seconds. */
export const REACTION_SECONDS: Readonly<Record<Reaction, number>> = {
  feed: 1.9,
  pat: 1.7,
  throw: 1.2,
  discover: 1.35,
};

/** The pet's pose during a reaction: replaces its usual pose while it lasts. */
export interface ReactionPose {
  readonly hop: number;
  readonly squash: number;
  readonly lean: number;
  readonly eyesOpen: number;
  /** 0 to 1: how pink its cheeks glow. */
  readonly blush: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The pose `age` seconds into a reaction, or null once it's over. */
export function reactionPose(kind: Reaction, age: number): ReactionPose | null {
  if (age < 0 || age >= REACTION_SECONDS[kind]) return null;
  switch (kind) {
    case "discover": {
      const jump = Math.sin(Math.PI * clamp01(age / 0.46));
      return { hop: jump * 0.23, squash: 1 + 0.12 * jump, lean: -0.1, eyesOpen: 1, blush: 0 };
    }
    case "feed": {
      if (age < 0.5) return { hop: 0, squash: 1, lean: 0.25, eyesOpen: 1, blush: 0 }; // watching it fall
      if (age < 1.5) {
        // Munching: nodding into the snack.
        return {
          hop: 0,
          squash: 0.95,
          lean: 0.4 + Math.sin(age * 18) * 0.12,
          eyesOpen: 0.5,
          blush: 0.3,
        };
      }
      const hop = Math.sin(((age - 1.5) / 0.4) * Math.PI);
      return { hop: Math.max(0, hop) * 0.3, squash: 1.05, lean: -0.1, eyesOpen: 1, blush: 0.3 };
    }
    case "pat": {
      // Squished under the hand, then wobbling back up.
      const press = Math.sin(Math.PI * clamp01(age / 0.45));
      const wobble = age > 0.45 ? Math.sin(age * 14) * 0.08 * Math.exp(-(age - 0.45) * 3) : 0;
      const fade = 1 - clamp01((age - 1.2) / 0.5);
      return { hop: 0, squash: 1 - press * 0.25 + wobble, lean: 0, eyesOpen: 0.15, blush: fade };
    }
    case "throw": {
      const left = 1 - age / REACTION_SECONDS.throw;
      return {
        hop: Math.abs(Math.sin(age * 10)) * 0.28 * left,
        squash: 1,
        lean: -0.15,
        eyesOpen: 1,
        blush: 0,
      };
    }
  }
}

/** The snack during "feed": how high it is above the ground and how big, or null when gone. */
export function snackAt(age: number): { readonly height: number; readonly scale: number } | null {
  if (age < 0 || age >= 1.5) return null;
  if (age < 0.5) {
    const t = age / 0.5;
    return { height: 0.12 + 2.1 * (1 - t * t), scale: 1 }; // falling, speeding up
  }
  return { height: 0.12, scale: 1 - (age - 0.5) / 1 }; // eaten bit by bit
}

/** Hearts during "pat": each one's rise, sideways drift and opacity, or null when it's gone. */
export const HEARTS = 3;
export function heartAt(
  index: number,
  age: number,
): { readonly rise: number; readonly drift: number; readonly opacity: number } | null {
  const t = (age - index * 0.22) / 1.2;
  if (t < 0 || t >= 1) return null;
  return {
    rise: t * 1.1,
    drift: Math.sin(t * Math.PI * 2 + index * 2) * 0.18 + (index - 1) * 0.25,
    opacity: t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8,
  };
}

/**
 * A thrown ball's flight from `from` to `to`: an arc whose height grows with the distance,
 * then two smaller bounces where it lands. Returns where it is and how high, `age` seconds
 * after the throw, or null once it's come to rest.
 */
export function ballFlight(
  from: Point,
  to: Point,
  age: number,
): { readonly position: Point; readonly height: number } | null {
  const metres = distance(from, to);
  const flight = 0.5 + metres * 0.035;
  const first = 0.35; // seconds of the first bounce
  const second = 0.22;
  const total = flight + first + second;
  if (age < 0 || age >= total) return null;
  if (age < flight) {
    const t = age / flight;
    return {
      position: between(from, to, t),
      height: 4 * Math.max(1.2, metres * 0.3) * t * (1 - t),
    };
  }
  const after = age - flight;
  const inFirst = after < first;
  const t = inFirst ? after / first : (after - first) / second;
  const peak = inFirst ? 0.5 : 0.18;
  return { position: to, height: 4 * peak * t * (1 - t) };
}
