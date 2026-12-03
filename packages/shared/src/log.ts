import { describeEvent, type BrainEvent } from "@wubbo/brain";
import type { LogLine } from "./api.ts";

export interface LogLinesResult {
  /** Oldest first, in the order the events happened. */
  readonly lines: readonly LogLine[];
  /** Pass this back in next time, so a repeat of the same action stays quiet. */
  readonly lastActionId: string | null;
}

/**
 * Turns brain events into log lines. "Starts sitting" five times in a row says nothing new,
 * so a decision only gets a line when the action changes. Used by the server and by the
 * browser's local mode, so both logs read the same.
 */
export function logLinesFor(
  events: readonly BrainEvent[],
  petName: string,
  lastActionId: string | null,
): LogLinesResult {
  const lines: LogLine[] = [];
  let last = lastActionId;
  for (const event of events) {
    if (event.type === "decided") {
      if (event.decision.actionId === last) continue;
      last = event.decision.actionId;
    }
    const text = describeEvent(event, petName);
    if (text) lines.push({ atMs: event.atMs, text });
  }
  return { lines, lastActionId: last };
}
