import type { Needs } from "./needs.ts";

/** The numbers that shape how a pet behaves. Tweak these with `pnpm brain:sim`. */
export interface Tuning {
  /** How many points each need loses per hour. */
  readonly decayPerHour: Needs;
  /** Walking speed in metres per second. */
  readonly walkSpeed: number;
  /**
   * How long the pet stays exploring a wild biome it's just reached (beach, desert, snow)
   * before setting off for the one it's missed longest, hours.
   */
  readonly biomeStayHours: number;
  /**
   * The cost of getting up and going to an object to use it. It stops the pet topping up
   * needs that are nearly full. Free actions (sitting, wandering) don't pay it.
   */
  readonly effort: number;
  /**
   * How much rain or snow puts the pet off doing something out in the open, and draws it to
   * shelter, at full strength: enough to send it indoors or under a tree for its pastimes,
   * not enough to beat a real need.
   */
  readonly weatherDislike: number;
  /** The largest random bonus added to a score, so near-ties don't always go the same way. */
  readonly jitter: number;
  /** A need dropping below this emits a `needLow` event. */
  readonly lowNeed: number;
  /** Safety limit on state changes within one tick. */
  readonly maxStepsPerTick: number;
  /**
   * The most that enjoying an action can add to its score (personality and likes together).
   * Kept well below what a low need is worth, so fun never beats a real need.
   */
  readonly enjoyment: number;
  /** How much an hour spent on an action lately takes off its score. */
  readonly boredomPerHour: number;
  /** Time spent on something counts half as much after this long. */
  readonly boredomHalfLifeSeconds: number;
  /** Choices older than this are forgotten. */
  readonly boredomWindowSeconds: number;
  /** Boredom above this gets a mention in the "why" ("bored of sitting"). */
  readonly boredomMention: number;

  // Memory
  /** Relief (need benefit) that feels as good as it gets. */
  readonly reliefForFullFeeling: number;
  /** Moments that felt weaker than this aren't remembered at all. */
  readonly minFeeling: number;
  /** How a visitor's attention feels. */
  readonly visitorFeeling: number;
  /** The most moments held in short-term memory between sleeps. */
  readonly shortTermLimit: number;
  /** The most moments kept in long-term memory. */
  readonly longTermLimit: number;
  /** How many of the day's moments sleep keeps for good. */
  readonly keepPerNight: number;
  /** Moments less remarkable than this (feeling × novelty) are forgotten at night. */
  readonly minSalience: number;
  /** Each night, how far a like moves towards how that action felt today (0 to 1). */
  readonly likeLearningRate: number;
  /** How much of a like survives a night without doing it, so tastes can change. */
  readonly likeRetention: number;
  /** A like this strong counts as a favourite thing. */
  readonly favouriteAt: number;
  /** How much a learned like counts towards enjoyment, compared with personality (1). */
  readonly likeWeight: number;
  /** Starting one of these actions ends the pet's day: it sorts its memories and gets a digest. */
  readonly sleepActionIds: readonly string[];
  /** Daytime naps: pushed away at night, when the pet should sleep properly instead. */
  readonly napActionIds: readonly string[];
  /** Setting off to explore (on foot, or by train): what wanderlust pulls towards. */
  readonly journeyActionIds: readonly string[];
  /**
   * Wanderlust: how much setting off to explore is pulled up, at most, when the pet hasn't
   * seen one of the biomes for `wanderlustHours`. Whatever its personality, it gets round the
   * planet, but it's kept below what a real need is worth.
   */
  readonly wanderlust: number;
  readonly wanderlustHours: number;
  /**
   * A visitor's suggestion it liked, for something it can already do: how much it pulls (if it
   * loves the idea, and if it just likes it), and for how long, hours. Several visitors
   * suggesting the same thing don't add up: the strongest counts.
   */
  readonly nudge: { readonly loves: number; readonly likes: number; readonly hours: number };
  /**
   * Curiosity about something new in an updated world: how much it pulls towards going to see
   * it (enough to make the trip, never more than a real need), and for how long, hours.
   */
  readonly curiosity: { readonly pull: number; readonly hours: number };
  /**
   * Animals spotted nearby: how much they pull it over to see them at most (right beside it),
   * fading to nothing `metres` away. Kept below a real need, like wanderlust.
   */
  readonly sighting: { readonly pull: number; readonly metres: number };
  /** A pet that hasn't slept for this long gets its day ended anyway. */
  readonly longestDaySeconds: number;

  // Day and night
  /**
   * When it's dark (hours, on the pet's clock), and how long dusk and dawn take: the sky, the
   * lit windows, and when a day ends (at dawn). How sleepy the pet is goes by `bedtime`.
   */
  readonly night: {
    readonly startHour: number;
    readonly endHour: number;
    readonly rampHours: number;
  };
  /**
   * The pet's own hours: it gets sleepy over `rampHours` before `bedHour`, is sleepy until
   * `wakeHour`, and a night's sleep lasts until then. Late to bed and up at dawn, so it's
   * asleep when hardly anyone visits. From `napsWaneHour` a nap gets less and less tempting
   * until bedtime: in the evening, when most people come to see it, it stays up and about.
   */
  readonly bedtime: {
    readonly bedHour: number;
    readonly wakeHour: number;
    readonly rampHours: number;
    readonly napsWaneHour: number;
  };
  /** At bedtime, energy feels this much lower than it is, so the pet heads to bed. */
  readonly nightTiredness: number;
  /** At bedtime, every other need feels this much less pressing: nothing seems worth staying up for. */
  readonly nightCalm: number;
  /** In the day, energy feels this much higher than it is, so it only naps when it's tired. */
  readonly dayAlertness: number;
  /**
   * How strongly a proper sleep (`sleepActionIds`) is tied to bedtime: up to this much added
   * for a tired pet when it's sleepy. Out of its hours a night's sleep isn't offered at all.
   */
  readonly bedtimePull: number;
  /** While asleep, needs other than energy drain at this fraction of their usual rate. */
  readonly asleepDecay: number;
}

export const DEFAULT_TUNING: Tuning = {
  decayPerHour: { hunger: 7, energy: 2, fun: 8, social: 4, hygiene: 3 },
  walkSpeed: 1,
  biomeStayHours: 3,
  effort: 0.02,
  weatherDislike: 0.07,
  jitter: 0.005,
  lowNeed: 20,
  maxStepsPerTick: 100,
  enjoyment: 0.04,
  boredomPerHour: 0.04,
  boredomHalfLifeSeconds: 1800,
  boredomWindowSeconds: 4 * 3600,
  boredomMention: 0.015,
  reliefForFullFeeling: 0.25,
  minFeeling: 0.15,
  visitorFeeling: 0.5,
  shortTermLimit: 40,
  longTermLimit: 60,
  keepPerNight: 3,
  minSalience: 0.2,
  likeLearningRate: 0.25,
  likeRetention: 0.97,
  favouriteAt: 0.2,
  likeWeight: 2,
  sleepActionIds: ["sleep", "umbrella-sleep"],
  napActionIds: ["nap"],
  journeyActionIds: ["journey", "ride-the-train"],
  wanderlust: 0.08,
  wanderlustHours: 24,
  nudge: { loves: 0.05, likes: 0.03, hours: 2 },
  curiosity: { pull: 0.12, hours: 72 },
  sighting: { pull: 0.02, metres: 30 },
  longestDaySeconds: 36 * 3600,
  night: { startHour: 22, endHour: 5, rampHours: 2 },
  bedtime: { bedHour: 0.5, wakeHour: 6, rampHours: 1, napsWaneHour: 19 },
  nightTiredness: 30,
  nightCalm: 20,
  dayAlertness: 20,
  bedtimePull: 0.35,
  asleepDecay: 0.25,
};
