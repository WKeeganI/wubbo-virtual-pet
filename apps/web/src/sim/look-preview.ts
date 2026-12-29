import {
  evolve,
  FIRST_EVOLUTION,
  NEWBORN_LOOKS,
  newDay,
  type Form,
  type Looks,
  type Today,
} from "@wubbo/brain";

/** Sample routines for the local viewer. Reuse the real growth rules without running a month of pathfinding. */
function routine(path: Form): Today {
  const day = newDay(0);
  const activity = (key: string, count: number) => ({
    key,
    count,
    label: key,
    seconds: count * 600,
    tags: [],
  });
  switch (path) {
    case "tide":
      return { ...day, activities: [activity("row", 4), activity("swim", 1)] };
    case "bloom":
      return { ...day, biomeSeconds: { forest: 6 * 3600 } };
    case "sun":
      return { ...day, biomeSeconds: { desert: 4 * 3600 } };
    case "frost":
      return { ...day, biomeSeconds: { snow: 5 * 3600 } };
    case "cloud":
      return { ...day, activities: [activity("eat", 4), activity("nap", 2)] };
    case "comet":
      return { ...day, metres: 3000 };
  }
}

export function previewNights(path: Form): Looks[] {
  const days = [NEWBORN_LOOKS];
  const today = routine(path);
  let looks = NEWBORN_LOOKS;
  for (let i = 1; i <= FIRST_EVOLUTION; i++) {
    looks = evolve(looks, today, path === "tide" ? 4 * i : 0).looks;
    days.push(looks);
  }
  return days;
}
