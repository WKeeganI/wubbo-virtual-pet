export interface RateLimiter {
  /** Counts one request for `key`. Returns 0 if allowed, or the seconds to wait if not. */
  take(key: string): number;
}

export interface RateLimitOptions {
  /** Requests allowed per key in each window. */
  readonly limit: number;
  readonly windowMs: number;
  readonly now: () => number;
}

/**
 * A fixed-window limiter: each key (a visitor's IP address) gets `limit` requests per
 * window. Kept in memory, which is fine for one server process. Small enough that a library
 * wouldn't earn its place.
 */
export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const windows = new Map<string, { startMs: number; count: number }>();

  function forget(nowMs: number) {
    for (const [key, window] of windows) {
      if (nowMs - window.startMs >= options.windowMs) windows.delete(key);
    }
  }

  return {
    take(key) {
      const nowMs = options.now();
      // Old windows are dropped now and then, so the map can't grow without limit.
      if (windows.size > 1000) forget(nowMs);
      const window = windows.get(key);
      if (!window || nowMs - window.startMs >= options.windowMs) {
        windows.set(key, { startMs: nowMs, count: 1 });
        return 0;
      }
      if (window.count < options.limit) {
        window.count++;
        return 0;
      }
      return Math.ceil((window.startMs + options.windowMs - nowMs) / 1000);
    },
  };
}
