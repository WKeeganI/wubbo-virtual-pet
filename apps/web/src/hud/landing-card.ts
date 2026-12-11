/*
 * The card over the planet when you arrive: whose planet it is, what they're doing, how to get
 * about once you're down, and a button to go down and visit. Enter (or Space) does the same.
 */

/** One line of "how to get about": the key (or gesture) and what it does. */
export type ControlHint = readonly [keys: string, does: string];

export interface LandingCard {
  /** What the pet's up to, under its name. */
  setStatus(line: string): void;
  /** Takes the card away (you're on your way down). */
  remove(): void;
}

export function createLandingCard(
  name: string,
  controls: readonly ControlHint[],
  onEnter: () => void,
  parent: HTMLElement = document.body,
): LandingCard {
  const card = document.createElement("section");
  card.className = "landing-card";
  card.setAttribute("aria-label", `${name}'s planet`);
  const title = document.createElement("h1");
  title.textContent = `${name}'s planet`;
  const status = document.createElement("p");
  status.className = "landing-status";
  status.setAttribute("role", "status");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "landing-enter";
  button.textContent = `Visit ${name}`;
  const hint = document.createElement("p");
  hint.className = "landing-hint";
  // A phone has no Enter key to mention.
  hint.textContent = window.matchMedia("(pointer: coarse)").matches
    ? "Drag to spin the planet"
    : "Drag to spin the planet · Enter to go down";
  // One compact line: each key in a <kbd> chip, then what it does.
  const keys = document.createElement("p");
  keys.className = "landing-keys";
  for (const [key, does] of controls) {
    const item = document.createElement("span");
    const chip = document.createElement("kbd");
    chip.textContent = key;
    item.append(chip, ` ${does}`);
    keys.append(item);
  }
  card.append(title, status, keys, button, hint);
  parent.append(card);
  button.focus({ preventScroll: true });

  let entered = false;
  const enter = () => {
    if (entered) return;
    entered = true;
    onEnter();
  };
  button.addEventListener("click", enter);
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      enter();
    }
  };
  window.addEventListener("keydown", onKey);

  return {
    setStatus(line) {
      if (status.textContent !== line) status.textContent = line;
    },
    remove() {
      window.removeEventListener("keydown", onKey);
      card.classList.add("leaving");
      // Fade out, then go.
      setTimeout(() => {
        card.remove();
      }, 400);
    },
  };
}
