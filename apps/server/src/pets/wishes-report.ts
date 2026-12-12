import {
  checkSaid,
  replyTo,
  sentenceText,
  type Opinion,
  type PetState,
  type World,
} from "@wubbo/brain";
import type { WishCount } from "./pet-store.ts";

/*
 * The wish list, as text: what visitors want most, with what the pet thinks of each now. For
 * `pnpm wishes` (private: it reads the database directly, it isn't on the website).
 */

const WISH_VIEWS: Readonly<Record<Opinion, string>> = {
  loves: "loves it",
  likes: "likes it",
  meh: "so-so",
  notKeen: "not keen",
  curious: "curious",
};

const REMOVAL_VIEWS: Readonly<Record<Opinion, string>> = {
  loves: "wants to keep it",
  likes: "quite likes it",
  meh: "doesn't mind",
  notKeen: "agrees",
  curious: "hasn't tried it",
};

/** "3 min ago", "2 h ago", "4 days ago". */
export function ago(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes.toString()} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours.toString()} h ago`;
  return `${Math.round(hours / 24).toString()} days ago`;
}

/** The wish list as a table: most asked first, removals in a list of their own. */
export function formatWishes(
  rows: readonly WishCount[],
  state: PetState,
  world: World,
  nowMs: number,
): string {
  if (rows.length === 0) return `Nobody has wished for anything for ${state.name} yet.`;
  const wishes: string[][] = [];
  const removals: string[][] = [];
  for (const row of rows) {
    const sentence = checkSaid(row);
    // A word since removed from the list: still counted, shown by its ids.
    if ("error" in sentence) {
      wishes.push([
        `(${row.shape}: ${row.words.join(", ")})`,
        row.count.toString(),
        ago(nowMs - row.lastAskedAt),
        "?",
      ]);
      continue;
    }
    const { opinion } = replyTo(state, sentence, world, 0);
    const text = sentenceText(sentence, state.name).replace(/\.$/, "");
    const remove = sentence.shape.purpose === "remove";
    const view =
      row.grantedAt !== null
        ? "granted ✓"
        : opinion
          ? (remove ? REMOVAL_VIEWS : WISH_VIEWS)[opinion]
          : "";
    (remove ? removals : wishes).push([
      text,
      row.count.toString(),
      ago(nowMs - row.lastAskedAt),
      view,
    ]);
  }
  const table = (title: string, lines: string[][]) => {
    if (lines.length === 0) return [];
    const head = ["", "asked", "last asked", state.name];
    const widths = head.map((h, i) => Math.max(h.length, ...lines.map((l) => (l[i] ?? "").length)));
    const row = (cells: readonly string[], number = "") =>
      `${number.padStart(3)}  ${cells.map((c, i) => (i === 1 ? c.padStart(widths[i] ?? 0) : c.padEnd(widths[i] ?? 0))).join("  ")}`.trimEnd();
    return [
      title,
      row([title === "Wishes" ? "wish" : "remove", ...head.slice(1)]),
      ...lines.map((line, i) => row(line, `${(i + 1).toString()}.`)),
      "",
    ];
  };
  return [...table("Wishes", wishes), ...table("Things to remove", removals)].join("\n").trimEnd();
}
