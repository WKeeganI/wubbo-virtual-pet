/*
 * Reaching the server, patiently: if it isn't there yet (still starting, restarting, or not
 * running), keep trying every few seconds and say so, rather than leave a blank page. Once it
 * answers, the page carries on as if nothing happened. The trying is passed in, so this is
 * plain logic that can be tested without a server.
 */

/** How long to wait between tries, milliseconds. */
export const RETRY_MS = 3000;

/** The one failure worth giving up on: this page is older (or newer) than the server. */
export function isOutOfDate(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("this page is out of date");
}

/**
 * Calls `connect` until it succeeds, waiting `wait()` between tries and telling
 * `onWaiting` how many have failed so far. Gives up only if the page is out of date (a
 * reload fixes that, not waiting).
 */
export async function connectPatiently<T>(
  connect: () => Promise<T>,
  onWaiting: (failures: number) => void,
  wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, RETRY_MS)),
): Promise<T> {
  for (let failures = 1; ; failures++) {
    try {
      return await connect();
    } catch (error) {
      if (isOutOfDate(error)) throw error;
      onWaiting(failures);
      await wait();
    }
  }
}
