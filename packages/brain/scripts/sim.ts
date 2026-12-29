// Simulates a pet and prints what it did. For tuning the brain's numbers.
//
//   pnpm brain:sim --hours 24 --seed 42
//   pnpm brain:sim --personality lazy=1,playful=-0.5 --quiet
//
// Node runs this .ts file directly (type stripping), no build step.

import { parseArgs } from "node:util";
import {
  createPet,
  createStarterWorld,
  describeEvent,
  describeMoment,
  explainDecision,
  formatSimTime,
  NEED_NAMES,
  simulate,
  summarizeActivities,
  TRAIT_NAMES,
  writeDigest,
  type Needs,
  type Personality,
  type TraitName,
} from "../src/index.ts";

const { values } = parseArgs({
  options: {
    hours: { type: "string" },
    days: { type: "string" },
    seed: { type: "string", default: "42" },
    name: { type: "string", default: "Wubbo" },
    personality: { type: "string", default: "" },
    "start-hour": { type: "string", default: "7" },
    quiet: { type: "boolean", default: false },
  },
});

function parsePersonality(text: string): Partial<Personality> {
  const traits: Partial<Record<TraitName, number>> = {};
  for (const pair of text.split(",").filter(Boolean)) {
    const [trait, value] = pair.split("=");
    if (!TRAIT_NAMES.includes(trait as TraitName)) {
      throw new Error(`Unknown trait "${String(trait)}". Traits: ${TRAIT_NAMES.join(", ")}`);
    }
    traits[trait as TraitName] = Number(value);
  }
  return traits;
}

if (values.days !== undefined && values.hours !== undefined)
  throw new Error("Choose --days or --hours");
const hours = values.days === undefined ? Number(values.hours ?? 24) : Number(values.days) * 24;
if (!Number.isFinite(hours) || hours <= 0) throw new Error("Choose a positive simulation length");
const seed = Number(values.seed);
const startMs = Number(values["start-hour"]) * 3600 * 1000;
const pet = createPet({ name: values.name, personality: parsePersonality(values.personality) });
const result = simulate({
  pet,
  world: createStarterWorld(),
  seed,
  durationSeconds: hours * 3600,
  startMs,
});

const round = (n: number) => Math.round(n).toString().padStart(3);
const needRow = (needs: Needs) => NEED_NAMES.map((n) => `${n} ${round(needs[n])}`).join("  ");
const duration = (seconds: number) =>
  `${Math.floor(seconds / 3600).toString()}h${Math.round((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0")}`;

console.log(`${pet.name}, ${hours.toString()}h from seed ${seed.toString()}\n`);

if (!values.quiet) {
  let snapshot = 0;
  for (const event of result.events) {
    while (
      snapshot < result.snapshots.length &&
      (result.snapshots[snapshot]?.atMs ?? Infinity) <= event.atMs
    ) {
      const s = result.snapshots[snapshot];
      if (s) console.log(`\n${formatSimTime(s.atMs)}  ── ${needRow(s.needs)}`);
      snapshot++;
    }
    if (event.type === "decided") {
      const d = event.decision;
      console.log(`${formatSimTime(event.atMs)}  ${d.label.padEnd(36)} ${explainDecision(d)}`);
    } else if (event.type === "needLow" || event.type === "needEmpty") {
      console.log(
        `${formatSimTime(event.atMs)}  ! ${event.need} ${event.type === "needEmpty" ? "ran out" : "is low"}`,
      );
    } else if (event.type === "dayEnded") {
      console.log(`${formatSimTime(event.atMs)}  ☾ ${describeEvent(event, pet.name) ?? ""}`);
      console.log(`             ${writeDigest(event.digest, pet.name)}`);
    }
  }
}

// One line per day: what it remembered and its favourite, even in --quiet mode.
console.log("Days");
for (const event of result.events) {
  if (event.type !== "dayEnded") continue;
  const { favourite, newFavourite, highlights } = event.digest;
  const liked = favourite
    ? `favourite: ${favourite.label} (${favourite.like.toFixed(2)})${newFavourite ? " NEW" : ""}`
    : "no favourite yet";
  const kept = highlights.map(describeMoment).join("; ") || "nothing memorable";
  console.log(`  ${formatSimTime(event.atMs)}  ${liked}  ·  ${kept}`);
  if (event.digest.changes.length) console.log("    " + event.digest.changes.join(" "));
}

console.log("\nTime spent");
for (const activity of summarizeActivities(result.events)) {
  const share = ((activity.seconds / (hours * 3600)) * 100).toFixed(0).padStart(3);
  console.log(
    `  ${activity.label.padEnd(36)} ${duration(activity.seconds).padStart(6)} ${share}%  ×${activity.count.toString()}`,
  );
}

const lowest = Object.fromEntries(
  NEED_NAMES.map((n) => [n, Math.min(...result.snapshots.map((s) => s.needs[n]))]),
) as Record<string, number>;
console.log(
  `\nLowest hourly reading: ${NEED_NAMES.map((n) => `${n} ${round(lowest[n] ?? 0)}`).join("  ")}`,
);
console.log(`Final: ${needRow(result.state.needs)}`);

console.log("Looks", result.state.looks);
const { likes } = result.state.memory;
console.log(
  `Likes: ${likes.length > 0 ? likes.map((l) => `${l.label} ${l.like.toFixed(2)}`).join(", ") : "none yet"}`,
);
