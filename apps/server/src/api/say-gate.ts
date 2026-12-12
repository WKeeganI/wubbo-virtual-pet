/*
 * Keeps the sentence builder from being spammed. Per real (UTC) day:
 * - each visitor can say so many sentences, and then gets a "come back tomorrow";
 * - each visitor counts once towards each wish, however often they say it;
 * - only so many sentences go into the pet's log (and so its saved events and digest).
 * Past those, the pet still replies, but nothing is counted or saved. It's all in memory,
 * nothing about visitors is written anywhere, and it forgets everything at midnight. The maps
 * are capped too, so a flood of different addresses can't make them grow without limit.
 */

export interface SayGateOptions {
  /** Sentences one visitor can say in a day. */
  readonly perVisitorPerDay: number;
  /** Sentences that go into the pet's log in a day, from everyone together. */
  readonly logsPerDay: number;
  /** The most visitors (and visitor-wish pairs) tracked in a day. */
  readonly maxTracked: number;
}

export interface SayVerdict {
  /** Whether to hear it at all (under the visitor's daily allowance). */
  readonly allowed: boolean;
  /** Whether it counts towards its wish: the visitor's first time today. */
  readonly counts: boolean;
  /** Whether it goes into the pet's log (and counts in its day). */
  readonly logs: boolean;
}

export interface SayGate {
  /** The verdict on `visitor` saying the sentence `key`, at `nowMs` (real time). */
  check(visitor: string, key: string, nowMs: number): SayVerdict;
}

const DAY_MS = 24 * 3_600_000;

export const SAY_DEFAULTS: SayGateOptions = {
  perVisitorPerDay: 10,
  logsPerDay: 100,
  maxTracked: 20_000,
};

export function createSayGate(options: SayGateOptions = SAY_DEFAULTS): SayGate {
  let day = -1;
  // Map ≈ Dictionary, Set ≈ HashSet: how many each visitor said today, and what.
  let said = new Map<string, number>();
  let heard = new Set<string>();
  let logged = 0;

  return {
    check(visitor, key, nowMs) {
      const today = Math.floor(nowMs / DAY_MS);
      if (today !== day) {
        day = today;
        said = new Map();
        heard = new Set();
        logged = 0;
      }
      const sofar = said.get(visitor) ?? 0;
      // A new visitor when the list is full can't be kept to an allowance: turned away.
      const full = !said.has(visitor) && said.size >= options.maxTracked;
      if (full || sofar >= options.perVisitorPerDay) {
        return { allowed: false, counts: false, logs: false };
      }
      said.set(visitor, sofar + 1);

      const pair = `${visitor}|${key}`;
      const counts = !heard.has(pair) && heard.size < options.maxTracked;
      if (counts) heard.add(pair);
      const logs = counts && logged < options.logsPerDay;
      if (logs) logged++;
      return { allowed: true, counts, logs };
    },
  };
}
