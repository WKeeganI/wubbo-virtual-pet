import { element } from "./element.ts";
import {
  SHAPES,
  searchWords,
  shapeById,
  slotsOf,
  type Said,
  type Shape,
  type Word,
} from "@wubbo/brain";
import { createWishBoard } from "./wish-board.ts";
import type { Letter, WishBoard } from "@wubbo/shared";
import type { SayOutcome } from "../pet-view.ts";

/*
 * "Say something": the sentence builder. Pick a sentence, tap a gap, search for a word and
 * pick it; only words from the list can be picked, so nothing typed ever leaves this page
 * (the search runs here, on the list shipped with it). Then send it and see the pet's reply.
 */

export interface SayPanel {
  /** Opens the panel, for the pet called `petName`. */
  open(petName: string): void;
}

/** A shape as a short choice: "Wubbo, you should …". */
function shapeLabel(shape: Shape, petName: string): string {
  return shape.parts
    .map((part) => (typeof part === "string" ? part.replaceAll("{name}", petName) : "…"))
    .join(" ")
    .replace(/ ([!?.,])/g, "$1");
}

export function createSayPanel(
  parent: HTMLElement,
  onSay: (said: Said) => Promise<SayOutcome>,
  onMailbag: () => Promise<readonly Letter[]>,
  onWishes: () => Promise<WishBoard>,
): SayPanel {
  const panel = element("dialog", "card say-panel");
  panel.setAttribute("aria-labelledby", "say-heading");
  const header = element("header");
  const heading = element("h2", undefined, "Say something");
  heading.id = "say-heading";
  const close = element("button", undefined, "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  const toggle = element("button", "wish-toggle", "⭐ Wish board");
  toggle.type = "button";
  header.append(heading, toggle, close);

  const shapes = element("div", "say-shapes");
  shapes.setAttribute("role", "group");
  shapes.setAttribute("aria-label", "What to say");
  const sentence = element("p", "say-sentence");
  const search = element("input", "say-search");
  search.type = "search";
  search.autocomplete = "off";
  search.setAttribute("aria-label", "Search for a word");
  const results = element("ul", "say-results");
  const send = element("button", "say-send", "Send");
  send.type = "button";
  const reply = element("p", "say-reply");
  reply.setAttribute("role", "status");
  // The mailbag: what others said lately, and the replies (all from the word list).
  const mailbagHeading = element("h3", "say-mailbag-heading", "📬 Mailbag");
  const mailbag = element("ul", "say-mailbag");
  const builder = element("div");
  builder.append(shapes, sentence, search, results, send, reply, mailbagHeading, mailbag);
  const board = createWishBoard(onWishes, (wish) => {
    showBoard(false);
    chooseShape(wish.shape.id);
    picks = [...wish.words];
    drawSentence();
    send.focus();
  });
  board.root.hidden = true;
  panel.append(header, builder, board.root);
  parent.append(panel);

  let petName = "";
  let shape: Shape = SHAPES[0] ?? { id: "", parts: [], purpose: "wish" };
  let picks: (Word | null)[] = [];
  let gap = 0;
  let sending = false;

  function showBoard(show: boolean) {
    builder.hidden = show;
    board.root.hidden = !show;
    heading.textContent = show ? "Wish board" : "Say something";
    toggle.textContent = show ? "← Back" : "⭐ Wish board";
    panel.scrollTop = 0;
    if (show) board.load(petName, shape.id === "look-great" ? "looks" : "open");
    else board.cancel();
  }

  toggle.addEventListener("click", () => {
    showBoard(board.root.hidden === true);
  });
  panel.addEventListener("close", () => {
    board.cancel();
  });

  const slots = () => slotsOf(shape);

  function drawShapes() {
    shapes.replaceChildren(
      ...SHAPES.map((each) => {
        const choice = element("button", "say-shape", shapeLabel(each, petName));
        choice.type = "button";
        choice.setAttribute("aria-pressed", String(each.id === shape.id));
        choice.addEventListener("click", () => {
          chooseShape(each.id);
        });
        return choice;
      }),
    );
  }

  function drawSentence() {
    let index = 0;
    sentence.replaceChildren(
      ...shape.parts.map((part) => {
        if (typeof part === "string") {
          return document.createTextNode(` ${part.replaceAll("{name}", petName)} `);
        }
        const at = index++;
        const word = picks[at] ?? null;
        const button = element(
          "button",
          `say-gap${at === gap ? " active" : ""}${word ? " filled" : ""}`,
          word ? `${word.emoji ?? ""} ${word.text}`.trim() : part.hint,
        );
        button.type = "button";
        button.addEventListener("click", () => {
          gap = at;
          drawSentence();
          drawResults();
          search.focus();
        });
        return button;
      }),
    );
    send.disabled = sending || picks.some((pick) => pick === null);
  }

  function drawResults() {
    const slot = slots()[gap];
    if (!slot) {
      results.replaceChildren();
      return;
    }
    search.placeholder = `Search for ${slot.hint}…`;
    const found = searchWords(search.value, slot.kinds);
    if (found.length === 0) {
      results.replaceChildren(element("li", "say-none", "No words like that yet."));
      return;
    }
    results.replaceChildren(
      ...found.map((word) => {
        const item = element("li");
        const button = element("button", "say-word", `${word.emoji ?? ""} ${word.text}`.trim());
        button.type = "button";
        button.addEventListener("click", () => {
          pick(word);
        });
        item.append(button);
        return item;
      }),
    );
  }

  /** Fills the current gap, then moves on to the next empty one. */
  function pick(word: Word) {
    picks[gap] = word;
    const next = picks.findIndex((p) => p === null);
    if (next >= 0) gap = next;
    search.value = "";
    reply.textContent = "";
    drawSentence();
    drawResults();
    if (next >= 0) search.focus();
    else send.focus();
  }

  function chooseShape(id: string) {
    shape = shapeById(id) ?? shape;
    picks = slots().map(() => null);
    gap = 0;
    search.value = "";
    reply.textContent = "";
    drawShapes();
    drawSentence();
    drawResults();
  }

  search.addEventListener("input", drawResults);
  // Enter picks the top result: quick with a keyboard.
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const slot = slots()[gap];
    const top = slot ? searchWords(search.value, slot.kinds)[0] : undefined;
    if (top) pick(top);
  });

  send.addEventListener("click", () => {
    if (picks.some((p) => p === null)) return;
    sending = true;
    toggle.disabled = true;
    drawSentence();
    const said: Said = { shape: shape.id, words: picks.flatMap((p) => (p ? [p.id] : [])) };
    void onSay(said).then((outcome) => {
      sending = false;
      toggle.disabled = false;
      if ("reply" in outcome) {
        reply.textContent = outcome.reply;
        reply.classList.remove("problem");
        // Ready for the next one, in the same shape.
        picks = slots().map(() => null);
        gap = 0;
      } else {
        reply.textContent = outcome.error;
        reply.classList.add("problem");
      }
      drawSentence();
      drawResults();
      refreshMailbag();
    });
  });

  function drawMailbag(letters: readonly Letter[]) {
    mailbagHeading.hidden = letters.length === 0;
    mailbag.replaceChildren(
      ...letters.map((letter) => {
        const item = element("li");
        item.append(
          element("q", undefined, letter.sentence),
          " ",
          element("span", undefined, letter.reply),
        );
        return item;
      }),
    );
  }

  function refreshMailbag() {
    onMailbag().then(drawMailbag, () => {
      drawMailbag([]);
    });
  }

  close.addEventListener("click", () => {
    panel.close();
  });

  return {
    open(name) {
      petName = name;
      showBoard(false);
      chooseShape(shape.id);
      refreshMailbag();
      // showModal(): the browser's own dialog handles focus, Escape and the backdrop.
      if (!panel.open) panel.showModal();
      search.focus();
    },
  };
}
