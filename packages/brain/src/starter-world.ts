import type { World } from "./world.ts";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** A small garden with the basics: food, a bed, a ball, a pond and a tree full of birds. */
export function createStarterWorld(): World {
  return {
    halfSize: 12,
    objects: [
      {
        id: "bowl",
        name: "food bowl",
        position: { x: 3, z: 2 },
        actions: [
          {
            id: "eat",
            label: "eating from the bowl",
            durationSeconds: 6 * MINUTE,
            effects: { hunger: 45, hygiene: -3 },
            tags: ["food"],
          },
        ],
      },
      {
        id: "bed",
        name: "bed",
        position: { x: -6, z: -4 },
        actions: [
          {
            id: "nap",
            label: "napping in the bed",
            durationSeconds: 45 * MINUTE,
            // A daytime pick-me-up. A proper sleep is still what a tired pet wants at night
            // (see bedtimePull in tuning.ts).
            effects: { energy: 12 },
            tags: ["rest"],
          },
          {
            id: "sleep",
            label: "sleeping in the bed",
            // A night's sleep: 8 hours, about +80 energy net of what drains while asleep.
            // Pulled towards night and pushed away by day (bedtimePull in tuning.ts).
            durationSeconds: 8 * HOUR,
            effects: { energy: 120 },
            tags: ["rest"],
          },
        ],
      },
      {
        id: "ball",
        name: "ball",
        position: { x: 5, z: -5 },
        actions: [
          {
            id: "play",
            label: "playing with the ball",
            durationSeconds: 15 * MINUTE,
            effects: { fun: 30, energy: -6, hygiene: -4 },
            tags: ["play"],
          },
        ],
      },
      {
        id: "pond",
        name: "pond",
        position: { x: -4, z: 7 },
        actions: [
          {
            id: "bathe",
            label: "splashing in the pond",
            durationSeconds: 10 * MINUTE,
            effects: { hygiene: 45, fun: 5, energy: -0.5 },
            tags: ["clean"],
          },
        ],
      },
      {
        id: "tree",
        name: "tree",
        position: { x: 8, z: 6 },
        actions: [
          {
            id: "chat",
            label: "chatting with the birds in the tree",
            durationSeconds: 12 * MINUTE,
            effects: { social: 30, fun: 4 },
            tags: ["social"],
          },
        ],
      },
    ],
    freeActions: [
      {
        id: "wander",
        label: "wandering around",
        where: "anywhere",
        durationSeconds: 10 * MINUTE,
        // A pastime: it restores nothing, so the pet only wanders when it feels like it
        // (curiosity) or is bored of sitting. Fun comes from the ball, the birds and the pond.
        effects: {},
        tags: ["explore"],
      },
      {
        id: "sit",
        label: "sitting and watching the world",
        where: "here",
        durationSeconds: 5 * MINUTE,
        // Halves tiredness while sitting (decay is 5/h) but restores nothing; fun still drains.
        effects: { energy: 0.2 },
        tags: ["rest"],
      },
    ],
  };
}
