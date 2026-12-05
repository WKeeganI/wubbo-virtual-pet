/*
 * A notice in the middle of the screen while the page starts: "Finding Wubbo…", or why it
 * can't yet. Shown from the very first moment, so the page is never a blank sky with no word
 * of what's going on.
 */

export interface StartNotice {
  /** Shows (or updates) the notice. `detail` is smaller text underneath. */
  show(title: string, detail?: string, kind?: "waiting" | "problem"): void;
  /** Takes the notice away: the garden's ready. */
  done(): void;
}

export function createStartNotice(parent: HTMLElement = document.body): StartNotice {
  const card = document.createElement("div");
  card.className = "start-notice";
  // Read out by screen readers as it changes.
  card.setAttribute("role", "status");
  const title = document.createElement("p");
  title.className = "start-notice-title";
  const detail = document.createElement("p");
  detail.className = "start-notice-detail";
  card.append(title, detail);
  parent.append(card);

  return {
    show(text, more = "", kind = "waiting") {
      title.textContent = text;
      detail.textContent = more;
      detail.hidden = more === "";
      card.dataset.kind = kind;
      card.hidden = false;
    },
    done() {
      card.remove();
    },
  };
}
