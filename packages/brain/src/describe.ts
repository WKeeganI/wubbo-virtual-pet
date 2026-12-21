import { BIOME_NAMES } from "./biomes.ts";
import { hourOfDay, sleepiness } from "./clock.ts";
import type { BrainEvent } from "./events.ts";
import type { NeedName } from "./needs.ts";
import type { PetState } from "./pet.ts";
import type { Decision } from "./scoring.ts";
import { DEFAULT_TUNING } from "./tuning.ts";

/** One line about what the pet is doing, e.g. "Wubbo is eating from the bowl". */
export function describeActivity(state: PetState): string {
  const { activity } = state;
  switch (activity.kind) {
    case "idle":
      return `${state.name} is deciding what to do`;
    case "moving":
      return `${state.name} is on the way to start ${activity.commitment.action.label}`;
    case "performing":
      return `${state.name} is ${activity.commitment.action.label}`;
  }
}

/** Enjoyment above this is worth a mention ("enjoys it"). */
const ENJOYMENT_MENTION = 0.015;
/** An animal close enough to pull this much is worth a mention ("spotted them nearby"). */
const SIGHTING_MENTION = 0.015;

/**
 * Why a decision was made, with the numbers: "hunger was 31, enjoys it; next best: napping".
 * For tuning (the brain:sim log); the pet's own log and the HUD just say what it's doing.
 */
export function explainDecision(decision: Decision): string {
  const reasons = decision.breakdown.helps
    .filter((help) => help.utility > 0.005)
    .slice(0, 2)
    .map((help) => `${help.need} was ${Math.round(help.value).toString()}`);
  const restsEnergy = decision.breakdown.helps.some(
    (help) => help.need === "energy" && help.utility > 0.005,
  );
  if (restsEnergy && sleepiness(decision.decidedAtMs, DEFAULT_TUNING) >= 0.5) {
    // Bedtime's round midnight: a little after is still late, not the small hours.
    const hour = hourOfDay(decision.decidedAtMs);
    reasons.push(hour >= 12 || hour < 3 ? "it's getting late" : "it's still night");
  }
  if (decision.falling !== "none") {
    reasons.push(decision.falling === "rain" ? "it's raining" : "it's snowing");
  }
  if (decision.breakdown.sighting > SIGHTING_MENTION) reasons.push("spotted them nearby");
  if (decision.breakdown.enjoyment > ENJOYMENT_MENTION) reasons.push("enjoys it");
  if (decision.boredOf) reasons.push(`bored of ${decision.boredOf}`);
  const why = reasons.length > 0 ? reasons.join(", ") : "nothing pressing";
  const runnerUp = decision.runnerUp ? `; next best: ${decision.runnerUp.label}` : "";
  return `${why}${runnerUp}`;
}

/** "a, b and c" */
function listOf(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}

/** How a low need feels, for log lines: hunger → "hungry". */
export const NEED_FEELINGS: Readonly<Record<NeedName, string>> = {
  hunger: "hungry",
  energy: "tired",
  fun: "bored",
  social: "lonely",
  hygiene: "grubby",
};

/**
 * One log line for an event, or null for events too small to mention (like arriving).
 * Written by code, like everything the pet says.
 */
export function describeEvent(event: BrainEvent, petName: string): string | null {
  switch (event.type) {
    case "decided":
      return `${petName} starts ${event.decision.label}`;
    case "needLow":
      return `${petName} is feeling ${NEED_FEELINGS[event.need]}`;
    case "needEmpty":
      return `${petName} is desperately ${NEED_FEELINGS[event.need]}!`;
    case "interacted":
      return `${petName} ${event.label}`;
    case "wishGranted":
      return `🎉 A wish came true: ${event.about}! (${event.count.toString()} ${event.count === 1 ? "visitor" : "visitors"} asked)`;
    case "noticed":
      return `${petName} spotted something new: ${listOf(event.things)}!`;
    case "heard":
      return `💬 “${event.sentence}” ${event.reply}`;
    case "arrived":
      // The forest is everywhere in between: only a first visit there is news.
      if (event.first) return `${petName} reaches ${BIOME_NAMES[event.biome]} for the first time!`;
      return event.biome === "forest" ? null : `${petName} reaches ${BIOME_NAMES[event.biome]}`;
    case "dayEnded": {
      const fell =
        event.reason === "sleep"
          ? `${petName} drifted off to sleep`
          : `${petName}'s long day is over`;
      const { favourite, newFavourite, day } = event.digest;
      return newFavourite && favourite
        ? `${fell}. New favourite thing: ${favourite.label}!`
        : `${fell}. ${petName}'s Daily Digest for day ${day.toString()} is ready`;
    }
    case "started":
    case "finished":
      return null;
  }
}

/** Formats simulated time (milliseconds since day 1, 00:00) as "day 1 07:05". */
export function formatSimTime(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000);
  const day = Math.floor(totalMinutes / 1440) + 1;
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `day ${day.toString()} ${pad(hours)}:${pad(minutes)}`;
}

export interface ActivitySummary {
  readonly label: string;
  readonly count: number;
  readonly seconds: number;
}

/** Total time spent on each action, from the `finished` events. Most time first. */
export function summarizeActivities(events: readonly BrainEvent[]): ActivitySummary[] {
  // Map ≈ Dictionary<TKey, TValue>; keeps insertion order.
  const totals = new Map<string, { count: number; seconds: number }>();
  for (const event of events) {
    if (event.type !== "finished") continue;
    const total = totals.get(event.label) ?? { count: 0, seconds: 0 };
    totals.set(event.label, {
      count: total.count + 1,
      seconds: total.seconds + event.durationSeconds,
    });
  }
  return [...totals]
    .map(([label, total]) => ({ label, ...total }))
    .sort((a, b) => b.seconds - a.seconds);
}
