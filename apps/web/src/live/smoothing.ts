import { distance, moveTowards, type Point } from "@wubbo/brain";

/** Further than this from where the server says, and the pet just appears there. */
export const SNAP_DISTANCE = 4;

/**
 * The server sends the pet's position about once a second; drawn as-is it would hop.
 * Spread each walking update over a second plus a little room for network jitter. Repeated
 * messages with the same tick don't restart the stride. On arrival, close the last gap promptly.
 */
export function smoothPosition(
  shown: Point,
  target: Point,
  walkSpeed: number,
  dtSeconds: number,
  tickAgeSeconds?: number,
): Point {
  const gap = distance(shown, target);
  if (gap > SNAP_DISTANCE) return target;
  const limit = walkSpeed * 1.25 * dtSeconds;
  if (tickAgeSeconds === undefined || tickAgeSeconds >= 1.15)
    return moveTowards(shown, target, limit);
  const remaining = 1.15 - tickAgeSeconds + dtSeconds;
  return moveTowards(shown, target, Math.min(limit, (gap * dtSeconds) / remaining));
}

/**
 * The scenery runs on the pet's clock. Advance between one-second ticks, correcting network
 * jitter at up to 6% of normal speed. Only a fresh snapshot or a long gap resets the clock.
 * Both timestamps are milliseconds. The browser supplies monotonic time (performance.now()).
 */
export function createSceneClock() {
  let tick = 0;
  let received = 0;
  let previous = 0;
  let shown = 0;

  return {
    sync(nowMs: number, at: number, snapshot = false) {
      // Interactions can broadcast the same tick more than once.
      if (!snapshot && nowMs <= tick) return;
      tick = nowMs;
      received = at;
      if (snapshot || Math.abs(tick - shown) > 3000) {
        shown = tick;
        previous = at;
      }
    },
    advance(at: number) {
      const elapsed = Math.max(0, at - previous);
      previous = at;
      const target = tick + Math.max(0, at - received);
      const error = target - (shown + elapsed);
      const limit = elapsed * 0.06;
      // A disconnected tab mustn't send the train off round the world on its own.
      shown = Math.min(tick + 2000, shown + elapsed + Math.max(-limit, Math.min(limit, error)));
      return shown;
    },
  };
}
