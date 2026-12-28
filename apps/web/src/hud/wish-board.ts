import { checkSaid, sentenceText, type Sentence } from "@wubbo/brain";
import { grantUpdate, WISH_VIEWS, type WishBoard } from "@wubbo/shared";
import { element } from "./element.ts";

const date = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** One board inside the sentence builder. Choosing an idea fills the gaps but never sends it. */
export function createWishBoard(
  fetchWishes: () => Promise<WishBoard>,
  choose: (sentence: Sentence) => void,
) {
  const root = element("section", "wish-board");
  const tabs = element("div", "wish-choices");
  const wanted = element("button", undefined, "Most wanted");
  const granted = element("button", undefined, "Granted");
  tabs.append(wanted, granted);
  const content = element("div");
  content.setAttribute("aria-live", "polite");
  root.append(tabs, content);
  let generation = 0;
  let history = false;
  let board: WishBoard | null = null;
  let petName = "";

  function draw() {
    wanted.setAttribute("aria-pressed", String(!history));
    granted.setAttribute("aria-pressed", String(history));
    if (!board) return;
    const list = element("ol", "wish-list");
    const entries = history ? board.granted : board.open;
    if (!entries.length) {
      content.replaceChildren(
        element(
          "p",
          "wish-empty",
          history
            ? "When an update brings a wish to life, its story will appear here."
            : "No open wishes yet. Go back and suggest something new!",
        ),
      );
      return;
    }
    const intro = element(
      "p",
      "wish-intro",
      history
        ? `What visitors helped bring to ${petName}’s world, newest first.`
        : `What visitors want for ${petName}. Each wish counts once per visitor a day.`,
    );
    for (const [index, wish] of entries.entries()) {
      const item = element("li");
      const icon = element("span", "wish-icon", wish.emoji);
      icon.setAttribute("aria-hidden", "true");
      const body = element("div", "wish-copy");
      const title = element("strong", undefined, wish.about);
      const count = `${wish.count.toLocaleString()} ${wish.count === 1 ? "request" : "requests"}`;
      if ("grantedAt" in wish) {
        body.append(
          element("small", "wish-date", date.format(wish.grantedAt) + " · " + count),
          title,
          element("p", undefined, grantUpdate(wish, petName)),
        );
        item.append(icon, body);
      } else {
        const sentence = checkSaid(wish.request);
        if ("error" in sentence) continue;
        const pick = element("button", "wish-pick", "Wish too");
        pick.setAttribute("aria-label", "Wish too. " + sentenceText(sentence, petName));
        pick.addEventListener("click", () => {
          choose(sentence);
        });
        body.append(
          title,
          element("p", undefined, `${count} · ${petName} ${WISH_VIEWS[wish.opinion]}`),
        );
        item.append(element("span", "wish-rank", String(index + 1)), icon, body, pick);
      }
      list.append(item);
    }
    content.replaceChildren(intro, list);
  }

  wanted.addEventListener("click", () => {
    history = false;
    draw();
  });
  granted.addEventListener("click", () => {
    history = true;
    draw();
  });

  function load(name: string) {
    petName = name;
    const request = ++generation;
    board = null;
    history = false;
    draw();
    content.replaceChildren(element("p", "wish-empty", "Loading wishes…"));
    void fetchWishes().then(
      (data) => {
        if (request !== generation) return;
        board = data;
        draw();
      },
      () => {
        if (request !== generation) return;
        const retry = element("button", undefined, "Try again");
        retry.addEventListener("click", () => {
          load(name);
        });
        content.replaceChildren(element("p", "wish-empty", "Couldn’t load the wish board."), retry);
      },
    );
  }

  return {
    root,
    load,
    cancel() {
      generation++;
    },
  };
}
