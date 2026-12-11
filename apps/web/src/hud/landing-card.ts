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
  // A <dl> (description list) pairs each key with what it does, for screen readers too.
  const keys = document.createElement("dl");
  keys.className = "landing-keys";
  for (const [key, does] of controls) {
    const term = document.createElement("dt");
    term.textContent = key;
    const detail = document.createElement("dd");
    detail.textContent = does;
    keys.append(term, detail);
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
